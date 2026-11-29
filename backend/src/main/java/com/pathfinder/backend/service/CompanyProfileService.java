package com.pathfinder.backend.service;

import com.pathfinder.backend.dto.CompanyProfileDto;
import com.pathfinder.backend.entity.CompanyProfile;
import com.pathfinder.backend.entity.User;
import com.pathfinder.backend.enums.UserRole;
import com.pathfinder.backend.repository.CompanyProfileRepository;
import com.pathfinder.backend.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

@Service
@Transactional
public class CompanyProfileService {

    private static final Logger log = LoggerFactory.getLogger(CompanyProfileService.class);

    private static final Set<String> PUBLIC_EMAIL_DOMAINS = Set.of(
            "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "rocketmail.com",
            "outlook.com", "hotmail.com", "live.com", "msn.com",
            "icloud.com", "me.com", "mac.com",
            "proton.me", "protonmail.com",
            "aol.com", "zoho.com", "mail.com", "gmx.com", "yandex.com",
            "fastmail.com", "tutanota.com", "inbox.com"
    );

    private final CompanyProfileRepository companyProfileRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;

    public CompanyProfileService(CompanyProfileRepository companyProfileRepository,
                                 UserRepository userRepository,
                                 NotificationService notificationService) {
        this.companyProfileRepository = companyProfileRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
    }

    @Transactional
    public CompanyProfileDto getProfileByEmail(String email) {
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email not provided in authentication context");
        }

        User user = userRepository.findByEmail(email).orElse(null);
        if (user == null) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found for email: " + email);
        }

        // Strictly verify user has COMPANY or ADMIN role
        if (user.getRole() != UserRole.COMPANY && user.getRole() != UserRole.ADMIN) {
            throw new AccessDeniedException("Access denied: Company role required");
        }

        // Auto-provision default CompanyProfile if not present (e.g. fresh company account)
        CompanyProfile profile = companyProfileRepository.findByUserId(user.getId())
                .orElseGet(() -> {
                    String defaultName = user.getEmail() != null && user.getEmail().contains("@")
                            ? user.getEmail().split("@")[0]
                            : "My Company";
                    CompanyProfile newProfile = CompanyProfile.builder()
                            .user(user)
                            .companyName(defaultName)
                            .industry("Technology")
                            .description("Company profile")
                            .website("")
                            .verified(false)
                            .build();
                    return companyProfileRepository.save(newProfile);
                });

        return mapToDto(profile);
    }

    @Transactional
    public CompanyProfileDto updateProfile(String email, CompanyProfileDto dto) {
        if (email == null || email.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Email not provided in authentication context");
        }

        User user = userRepository.findByEmail(email)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found for email: " + email));

        // Strictly verify user has COMPANY or ADMIN role
        if (user.getRole() != UserRole.COMPANY && user.getRole() != UserRole.ADMIN) {
            throw new AccessDeniedException("Access denied: Company role required");
        }

        CompanyProfile profile = companyProfileRepository.findByUserId(user.getId())
                .orElseGet(() -> {
                    String defaultName = (dto != null && dto.getCompanyName() != null && !dto.getCompanyName().isBlank())
                            ? dto.getCompanyName()
                            : (user.getEmail() != null ? user.getEmail().split("@")[0] : "My Company");
                    CompanyProfile newProfile = CompanyProfile.builder()
                            .user(user)
                            .companyName(defaultName)
                            .verified(false)
                            .build();
                    return companyProfileRepository.save(newProfile);
                });

        if (dto != null) {
            if (dto.getCompanyName() != null) profile.setCompanyName(dto.getCompanyName());
            if (dto.getIndustry() != null) profile.setIndustry(dto.getIndustry());
            if (dto.getDescription() != null) profile.setDescription(dto.getDescription());
            if (dto.getLogoUrl() != null) profile.setLogoUrl(dto.getLogoUrl());
            if (dto.getWebsite() != null) {
                // If website changes to a different domain on a verified profile, reset verification
                if (Boolean.TRUE.equals(profile.getVerified())) {
                    String oldDomain = extractDomain(profile.getWebsite());
                    String newDomain = extractDomain(dto.getWebsite());
                    if (oldDomain != null && !oldDomain.equalsIgnoreCase(newDomain)) {
                        log.info("Company '{}' changed website from '{}' to '{}'. Resetting verified status.",
                                profile.getCompanyName(), profile.getWebsite(), dto.getWebsite());
                        profile.setVerified(false);
                        profile.setVerifiedWorkEmail(null);
                        profile.setVerificationOtp(null);
                        profile.setOtpExpiresAt(null);
                    }
                }
                profile.setWebsite(dto.getWebsite());
            }
        }

        return mapToDto(companyProfileRepository.save(profile));
    }

    @Transactional
    public Map<String, Object> sendDomainOtp(String authEmail, String workEmail) {
        if (authEmail == null || authEmail.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        if (workEmail == null || workEmail.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Work email is required");
        }

        String email = workEmail.trim().toLowerCase();
        if (!email.matches("^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid work email address format");
        }

        String emailDomain = email.substring(email.indexOf('@') + 1);
        if (PUBLIC_EMAIL_DOMAINS.contains(emailDomain)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Public email providers (@" + emailDomain + ") cannot be used for official domain verification. Please use an official corporate work email.");
        }

        User user = userRepository.findByEmail(authEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        CompanyProfile profile = companyProfileRepository.findByUserId(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Company profile not found"));

        String websiteDomain = extractDomain(profile.getWebsite());
        if (websiteDomain == null || websiteDomain.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Please provide and save your official company website URL in your profile before verifying domain.");
        }

        boolean domainMatches = emailDomain.equalsIgnoreCase(websiteDomain)
                || emailDomain.endsWith("." + websiteDomain)
                || websiteDomain.endsWith("." + emailDomain);

        if (!domainMatches) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Work email domain (@" + emailDomain + ") does not match company website domain (" + websiteDomain + ").");
        }

        String otp = String.format("%06d", new SecureRandom().nextInt(1_000_000));
        profile.setVerificationOtp(otp);
        profile.setOtpExpiresAt(LocalDateTime.now().plusMinutes(10));
        profile.setVerifiedWorkEmail(email);
        companyProfileRepository.save(profile);

        boolean mailConfigured = notificationService.isMailConfigured();
        if (mailConfigured) {
            try {
                notificationService.sendCompanyVerificationOtpEmail(email, profile.getCompanyName(), otp);
                log.info("Domain verification OTP email queued for {} ({})", email, profile.getCompanyName());
            } catch (Exception ex) {
                log.error("Failed to send OTP email to {}: {}", email, ex.getMessage(), ex);
            }
        } else {
            log.info("MAIL NOT CONFIGURED: Domain verification OTP for {} is: {}", email, otp);
        }

        Map<String, Object> result = new HashMap<>();
        result.put("message", "Verification code sent to " + email);
        if (!mailConfigured) {
            result.put("devFallbackOtp", otp);
        }
        return result;
    }

    @Transactional
    public CompanyProfileDto confirmDomainOtp(String authEmail, String otp, String workEmail) {
        if (authEmail == null || authEmail.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        if (otp == null || otp.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Verification code is required");
        }

        User user = userRepository.findByEmail(authEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        CompanyProfile profile = companyProfileRepository.findByUserId(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Company profile not found"));

        if (profile.getVerificationOtp() == null || profile.getOtpExpiresAt() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "No active verification code found. Please request a new verification code.");
        }

        if (LocalDateTime.now().isAfter(profile.getOtpExpiresAt())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Verification code has expired. Please request a new verification code.");
        }

        if (!profile.getVerificationOtp().trim().equals(otp.trim())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Invalid verification code. Please check the code and try again.");
        }

        if (workEmail != null && !workEmail.isBlank()) {
            profile.setVerifiedWorkEmail(workEmail.trim().toLowerCase());
        }

        profile.setVerified(true);
        profile.setVerificationOtp(null);
        profile.setOtpExpiresAt(null);

        CompanyProfile saved = companyProfileRepository.save(profile);
        log.info("Company '{}' (ID: {}) verified successfully via corporate domain email: {}",
                saved.getCompanyName(), saved.getId(), saved.getVerifiedWorkEmail());

        return mapToDto(saved);
    }

    public static String extractDomain(String url) {
        if (url == null || url.isBlank()) return null;
        String clean = url.trim().toLowerCase();
        // Remove scheme if present
        clean = clean.replaceFirst("^[a-zA-Z]+://", "");
        // Remove credentials
        if (clean.contains("@")) {
            clean = clean.substring(clean.indexOf("@") + 1);
        }
        // Remove path, query params, fragment
        int slashIdx = clean.indexOf('/');
        if (slashIdx != -1) clean = clean.substring(0, slashIdx);
        int queryIdx = clean.indexOf('?');
        if (queryIdx != -1) clean = clean.substring(0, queryIdx);
        int hashIdx = clean.indexOf('#');
        if (hashIdx != -1) clean = clean.substring(0, hashIdx);
        // Remove port
        int colonIdx = clean.indexOf(':');
        if (colonIdx != -1) clean = clean.substring(0, colonIdx);
        // Remove leading 'www.'
        if (clean.startsWith("www.")) {
            clean = clean.substring(4);
        }
        // Strip trailing dots
        clean = clean.replaceAll("\\.+$", "").trim();
        return clean.isEmpty() ? null : clean;
    }

    @Transactional
    public CompanyProfileDto uploadLogo(String authEmail, MultipartFile file) {
        if (authEmail == null || authEmail.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        if (file == null || file.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please provide an image file to upload");
        }

        // Limit size to max 5MB
        if (file.getSize() > 5 * 1024 * 1024) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "File size exceeds 5MB limit. Please upload a smaller image.");
        }

        String contentType = file.getContentType();
        if (contentType == null || (!contentType.equalsIgnoreCase("image/jpeg") &&
                !contentType.equalsIgnoreCase("image/jpg") &&
                !contentType.equalsIgnoreCase("image/png") &&
                !contentType.equalsIgnoreCase("image/webp"))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid image format. Allowed formats: PNG, JPG, JPEG, WEBP");
        }

        User user = userRepository.findByEmail(authEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        CompanyProfile profile = companyProfileRepository.findByUserId(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Company profile not found"));

        try {
            String base64Data = "data:" + contentType.toLowerCase() + ";base64," +
                    Base64.getEncoder().encodeToString(file.getBytes());
            profile.setLogoUrl(base64Data);
            CompanyProfile saved = companyProfileRepository.save(profile);
            log.info("Uploaded and persisted logo for company '{}' ({} bytes)", profile.getCompanyName(), file.getSize());
            return mapToDto(saved);
        } catch (IOException ex) {
            log.error("Failed to read uploaded logo bytes: {}", ex.getMessage(), ex);
            throw new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to process uploaded image file");
        }
    }

    @Transactional
    public CompanyProfileDto updateLogoUrl(String authEmail, String logoUrl) {
        if (authEmail == null || authEmail.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "User not authenticated");
        }
        User user = userRepository.findByEmail(authEmail)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "User not found"));
        CompanyProfile profile = companyProfileRepository.findByUserId(user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Company profile not found"));

        profile.setLogoUrl(logoUrl != null && !logoUrl.isBlank() ? logoUrl.trim() : null);
        CompanyProfile saved = companyProfileRepository.save(profile);
        log.info("Updated logoUrl for company '{}'", profile.getCompanyName());
        return mapToDto(saved);
    }

    @Transactional
    public CompanyProfileDto removeLogo(String authEmail) {
        return updateLogoUrl(authEmail, null);
    }

    private CompanyProfileDto mapToDto(CompanyProfile profile) {
        if (profile == null) return null;
        Long userId = profile.getUser() != null ? profile.getUser().getId() : null;
        String email = profile.getUser() != null ? profile.getUser().getEmail() : null;
        return CompanyProfileDto.builder()
                .id(profile.getId())
                .userId(userId)
                .email(email)
                .companyName(profile.getCompanyName() != null ? profile.getCompanyName() : "")
                .industry(profile.getIndustry() != null ? profile.getIndustry() : "")
                .description(profile.getDescription() != null ? profile.getDescription() : "")
                .website(profile.getWebsite() != null ? profile.getWebsite() : "")
                .verified(profile.getVerified() != null ? profile.getVerified() : false)
                .verifiedWorkEmail(profile.getVerifiedWorkEmail())
                .logoUrl(profile.getLogoUrl())
                .build();
    }
}
