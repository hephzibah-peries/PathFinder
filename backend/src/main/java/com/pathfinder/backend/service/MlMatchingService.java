package com.pathfinder.backend.service;

import com.pathfinder.backend.dto.MlBatchItemDto;
import com.pathfinder.backend.dto.MlBatchRankRequestDto;
import com.pathfinder.backend.dto.MlMatchRequestDto;
import com.pathfinder.backend.dto.MlMatchResponseDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.*;
import java.util.regex.Pattern;

@Service
public class MlMatchingService {

    private static final Logger log = LoggerFactory.getLogger(MlMatchingService.class);

    private final String mlServiceUrl;
    private final RestTemplate restTemplate;

    public MlMatchingService(
            @Value("${ml.service.url:http://localhost:8000}") String mlServiceUrl,
            RestTemplateBuilder restTemplateBuilder) {
        this.mlServiceUrl = mlServiceUrl != null && !mlServiceUrl.isBlank() ? mlServiceUrl : "http://localhost:8000";
        this.restTemplate = restTemplateBuilder
                .setConnectTimeout(Duration.ofMillis(3000))
                .setReadTimeout(Duration.ofMillis(3000))
                .build();
        log.info("Initialized MlMatchingService with ML service URL: {}", this.mlServiceUrl);
    }

    public MlMatchResponseDto predictMatch(MlMatchRequestDto request) {
        if (request == null) {
            request = new MlMatchRequestDto();
        }

        // 0. If CV is completely blank, immediately return honest zero match
        if (request.getCvText() == null || request.getCvText().isBlank()) {
            return deterministicFallback(request);
        }

        // 1. Attempt call to FastAPI ML Service with 3s timeout
        try {
            String targetUrl = mlServiceUrl.replaceAll("/+$", "") + "/predict-match";
            HttpHeaders headers = new HttpHeaders();
            headers.setContentType(MediaType.APPLICATION_JSON);

            HttpEntity<MlMatchRequestDto> entity = new HttpEntity<>(request, headers);
            ResponseEntity<Map> response = restTemplate.postForEntity(targetUrl, entity, Map.class);

            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                Map body = response.getBody();

                Double prob = parseDouble(body.get("shortlistProbability"), 0.0);
                Double sem = parseDouble(body.get("semanticScore"), 0.0);
                String fitCategory = body.get("fitCategory") != null ? body.get("fitCategory").toString() : "Moderate Fit";

                List<String> factors = parseStringList(body.get("topFactors"));
                if (factors.isEmpty()) {
                    factors = parseStringList(body.get("explanationFactors"));
                }
                List<String> matched = parseStringList(body.get("matchedSkills"));
                List<String> missing = parseStringList(body.get("missingSkills"));

                return MlMatchResponseDto.builder()
                        .shortlistProbability(prob)
                        .semanticScore(sem)
                        .fitCategory(fitCategory)
                        .explanationFactors(factors)
                        .modelSource("RandomForest + all-MiniLM-L6-v2 (ML Microservice)")
                        .matchedSkills(matched)
                        .missingSkills(missing)
                        .build();
            }
        } catch (Exception e) {
            log.info("ML Service unreachable or timed out at {}: {}. Executing deterministic fallback.", mlServiceUrl, e.getMessage());
        }

        // 2. Graceful deterministic fallback (never fails, never throws 500)
        return deterministicFallback(request);
    }

    public List<MlMatchResponseDto> rankBatch(MlBatchRankRequestDto batchRequest) {
        if (batchRequest == null || batchRequest.getItems() == null || batchRequest.getItems().isEmpty()) {
            return Collections.emptyList();
        }

        List<MlMatchResponseDto> results = new ArrayList<>();
        String baseCv = batchRequest.getCvText();

        for (MlBatchItemDto item : batchRequest.getItems()) {
            MlMatchRequestDto singleReq = new MlMatchRequestDto();

            if (item.getCandidateCvText() != null && !item.getCandidateCvText().isBlank()) {
                // Ranking applicants for an internship
                singleReq.setCvText(item.getCandidateCvText());
                singleReq.setJobTitle(batchRequest.getJobTitle());
                singleReq.setJobDescription(batchRequest.getJobDescription());
                singleReq.setRequiredSkills(batchRequest.getRequiredSkills());
            } else {
                // Ranking internships for a student CV
                singleReq.setCvText(baseCv);
                singleReq.setJobTitle(item.getTitle());
                singleReq.setJobDescription(item.getDescription());
                singleReq.setRequiredSkills(item.getSkills());
            }

            MlMatchResponseDto score = predictMatch(singleReq);
            score.setItemId(item.getId());
            results.add(score);
        }

        // Sort highest-to-lowest by shortlistProbability
        results.sort((a, b) -> Double.compare(
                b.getShortlistProbability() != null ? b.getShortlistProbability() : 0.0,
                a.getShortlistProbability() != null ? a.getShortlistProbability() : 0.0
        ));

        return results;
    }

    public MlMatchResponseDto deterministicFallback(MlMatchRequestDto request) {
        String cv = request.getCvText() != null ? request.getCvText().toLowerCase(Locale.ROOT) : "";
        List<String> required = (request.getRequiredSkills() != null && !request.getRequiredSkills().isEmpty())
                ? request.getRequiredSkills()
                : inferBenchmarkSkills(request.getJobTitle());

        List<String> matched = new ArrayList<>();
        List<String> missing = new ArrayList<>();

        if (cv.isBlank()) {
            missing.addAll(required);
            return MlMatchResponseDto.builder()
                    .shortlistProbability(0.0)
                    .semanticScore(0.0)
                    .fitCategory("Low Fit")
                    .explanationFactors(List.of("No CV text or profile skills provided for evaluation", "Upload a CV to calculate match scores"))
                    .modelSource("Deterministic Skill Evaluator")
                    .matchedSkills(List.of())
                    .missingSkills(missing)
                    .build();
        }

        for (String skill : required) {
            if (skill == null || skill.isBlank()) continue;
            String trimmed = skill.trim();
            if (isSkillPresentInCv(trimmed, cv)) {
                matched.add(trimmed);
            } else {
                missing.add(trimmed);
            }
        }

        int totalReq = Math.max(required.size(), 1);
        int matchedCount = matched.size();
        double coverageRatio = (double) matchedCount / totalReq;
        int matchPct = (int) Math.round(coverageRatio * 100);

        boolean hasProjects = cv.contains("project") || cv.contains("developed") || cv.contains("built") || cv.contains("github");
        boolean hasEducation = cv.contains("education") || cv.contains("university") || cv.contains("degree") || cv.contains("bachelor") || cv.contains("gpa");
        boolean hasExperience = cv.contains("experience") || cv.contains("intern") || cv.contains("work");

        // Calibrated realistic scoring without artificial minimum 20% floor
        double semanticScore;
        double shortlistProb;

        if (coverageRatio == 0.0) {
            // True zero match when no required skills are found
            semanticScore = 0.0;
            shortlistProb = 0.0;
        } else if (coverageRatio >= 0.90) {
            semanticScore = 88.0 + (hasProjects ? 4.0 : 0.0) + (hasExperience ? 3.0 : 0.0);
            shortlistProb = 85.0 + ((coverageRatio - 0.90) / 0.10) * 10.0 + (hasProjects ? 3.0 : 0.0);
        } else if (coverageRatio >= 0.65) {
            semanticScore = 65.0 + (coverageRatio * 20.0) + (hasProjects ? 4.0 : 0.0);
            shortlistProb = 62.0 + ((coverageRatio - 0.65) / 0.25) * 20.0 + (hasProjects ? 3.0 : 0.0);
        } else if (coverageRatio >= 0.35) {
            semanticScore = 40.0 + (coverageRatio * 25.0);
            shortlistProb = 35.0 + ((coverageRatio - 0.35) / 0.30) * 25.0 + (hasProjects ? 2.0 : 0.0);
        } else {
            // Low matches (e.g. 1 out of 6 = 16.7% coverage => ~15% shortlistProb)
            semanticScore = coverageRatio * 40.0;
            shortlistProb = (coverageRatio / 0.35) * 32.0;
        }

        semanticScore = Math.max(0.0, Math.min(98.0, semanticScore));
        shortlistProb = Math.max(0.0, Math.min(98.0, shortlistProb));

        String fitCategory;
        if (shortlistProb >= 75.0) {
            fitCategory = "Strong Fit";
        } else if (shortlistProb >= 40.0) {
            fitCategory = "Moderate Fit";
        } else {
            fitCategory = "Low Fit";
        }

        List<String> factors = new ArrayList<>();
        factors.add(String.format("Core Skill Coverage: %d/%d (%d%%)", matchedCount, totalReq, matchPct));
        if (!matched.isEmpty()) {
            factors.add("Matched Skills: " + String.join(", ", matched.subList(0, Math.min(4, matched.size()))));
        }
        if (!missing.isEmpty()) {
            factors.add("Missing Skills: " + String.join(", ", missing.subList(0, Math.min(3, missing.size()))));
        } else {
            factors.add("Complete alignment across required competencies");
        }
        factors.add(String.format("Semantic Alignment: %d%%", (int) Math.round(semanticScore)));
        factors.add("Model Engine: Deterministic Skill Evaluator");

        return MlMatchResponseDto.builder()
                .shortlistProbability(Math.round(shortlistProb * 10.0) / 10.0)
                .semanticScore(Math.round(semanticScore * 10.0) / 10.0)
                .fitCategory(fitCategory)
                .explanationFactors(factors)
                .modelSource("Deterministic Skill Evaluator")
                .matchedSkills(matched)
                .missingSkills(missing)
                .build();
    }

    private boolean isSkillPresentInCv(String skill, String cvText) {
        if (skill == null || skill.isBlank() || cvText == null || cvText.isBlank()) {
            return false;
        }
        String s = skill.trim().toLowerCase(Locale.ROOT);
        String cv = cvText.toLowerCase(Locale.ROOT);

        // 1. Direct contains
        if (cv.contains(s)) {
            return true;
        }

        // 2. Regex word boundary
        try {
            if (Pattern.compile("(?i)\\b" + Pattern.quote(s) + "\\b").matcher(cv).find()) {
                return true;
            }
        } catch (Exception ignored) {}

        // 3. Normalized alphanumeric matching (e.g. "REST APIs" -> "restapi", "Node.js" -> "nodejs")
        String strippedSkill = s.replaceAll("[^a-z0-9]", "");
        String strippedCv = cv.replaceAll("[^a-z0-9]", " ");
        if (!strippedSkill.isBlank() && strippedCv.contains(strippedSkill)) {
            return true;
        }

        // 4. Common industry synonyms and variations
        if (s.equals("rest apis") || s.equals("rest api") || s.equals("restful api") || s.equals("restful")) {
            return cv.contains("rest") || cv.contains("api");
        }
        if (s.equals("postgresql") || s.equals("postgres")) {
            return cv.contains("postgres") || cv.contains("postgresql") || cv.contains("psql");
        }
        if (s.equals("spring boot") || s.equals("spring")) {
            return cv.contains("spring") || cv.contains("springboot");
        }
        if (s.equals("react") || s.equals("reactjs") || s.equals("react.js")) {
            return cv.contains("react");
        }
        if (s.equals("typescript") || s.equals("ts")) {
            return cv.contains("typescript") || Pattern.compile("(?i)\\bts\\b").matcher(cv).find();
        }
        if (s.equals("javascript") || s.equals("js")) {
            return cv.contains("javascript") || Pattern.compile("(?i)\\bjs\\b").matcher(cv).find();
        }
        if (s.equals("docker")) {
            return cv.contains("docker") || cv.contains("container");
        }
        if (s.equals("kubernetes") || s.equals("k8s")) {
            return cv.contains("kubernetes") || cv.contains("k8s");
        }

        return false;
    }

    private List<String> inferBenchmarkSkills(String jobTitle) {
        String lower = jobTitle != null ? jobTitle.toLowerCase(Locale.ROOT) : "";
        if (lower.contains("data") || lower.contains("machine learning") || lower.contains("ai") || lower.contains("analytics")) {
            return List.of("Python", "SQL", "Machine Learning", "Deep Learning", "PyTorch", "TensorFlow", "NLP", "Pandas", "Scikit-Learn", "Statistics", "PostgreSQL", "MLOps");
        } else if (lower.contains("frontend") || lower.contains("front-end") || lower.contains("ui") || lower.contains("react")) {
            return List.of("React", "TypeScript", "JavaScript", "HTML", "CSS", "TailwindCSS", "Redux", "REST APIs", "Git", "Webpack", "Responsive Design");
        } else if (lower.contains("devops") || lower.contains("cloud") || lower.contains("sre")) {
            return List.of("Docker", "Kubernetes", "AWS", "CI/CD", "Terraform", "Linux", "Git", "Python", "Prometheus", "Bash", "Microservices");
        } else if (lower.contains("full stack") || lower.contains("fullstack")) {
            return List.of("Java", "Spring Boot", "React", "TypeScript", "JavaScript", "SQL", "PostgreSQL", "Docker", "REST APIs", "Git", "HTML/CSS");
        } else if (lower.contains("qa") || lower.contains("test")) {
            return List.of("Selenium", "Test Automation", "JUnit", "Cypress", "API Testing", "Postman", "JIRA", "Regression Testing", "SQL", "Python", "Performance Testing");
        } else if (lower.contains("mobile") || lower.contains("flutter") || lower.contains("android") || lower.contains("ios")) {
            return List.of("Flutter", "Dart", "React Native", "Android", "iOS", "Kotlin", "Swift", "REST APIs", "Git", "State Management", "Firebase");
        } else if (lower.contains("cyber") || lower.contains("security")) {
            return List.of("Network Security", "Penetration Testing", "Linux", "Python", "Vulnerability Assessment", "Cryptography", "SIEM", "Firewalls", "OWASP", "Ethical Hacking");
        } else if (lower.contains("ui/ux") || lower.contains("design")) {
            return List.of("Figma", "Wireframing", "Prototyping", "User Research", "Usability Testing", "UI Design", "Design Systems", "Adobe XD", "Information Architecture", "HTML/CSS");
        } else {
            return List.of("Java", "Spring Boot", "SQL", "PostgreSQL", "REST APIs", "Docker", "Git", "Data Structures", "Microservices", "Unit Testing", "CI/CD");
        }
    }

    private Double parseDouble(Object obj, Double defaultVal) {
        if (obj == null) return defaultVal;
        try {
            return Double.valueOf(obj.toString());
        } catch (Exception e) {
            return defaultVal;
        }
    }

    private List<String> parseStringList(Object obj) {
        if (obj instanceof List) {
            List<?> list = (List<?>) obj;
            return list.stream().filter(Objects::nonNull).map(Object::toString).collect(java.util.stream.Collectors.toList());
        }
        return Collections.emptyList();
    }
}
