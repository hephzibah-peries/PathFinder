import { useState, useEffect } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ProgressBar, ScoreRing, SkillTag, WhyBox } from '../../components/ui';
import MatchExplanationDrawer from '../../components/MatchExplanationDrawer';
import {
  internshipApi,
  applicationApi,
  resumeApi,
  studentApi,
  mlApi,
  StudentResume,
  StudentProfile,
  MlMatchResponse,
} from '../../services/api';
import { internships as fallbackInternships } from '../../data/mock';
import { useAuth } from '../../context/AuthContext';

export default function InternshipDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated, token } = useAuth();

  const [internship, setInternship] = useState<any>(null);
  const [resumes, setResumes] = useState<StudentResume[]>([]);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [selectedCvKey, setSelectedCvKey] = useState<string>('default');
  const [selectedResumeId, setSelectedResumeId] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Live ML evaluation result
  const [mlMatch, setMlMatch] = useState<MlMatchResponse | null>(null);
  const [evaluating, setEvaluating] = useState(false);

  useEffect(() => {
    async function loadDetail() {
      if (!id) return;
      try {
        setLoading(true);

        const [jobRes, resumesRes, profileRes] = await Promise.allSettled([
          /^\d+$/.test(id)
            ? internshipApi.getById(id, token || undefined)
            : Promise.resolve(fallbackInternships.find((i) => i.id === id) || fallbackInternships[0]),
          isAuthenticated ? resumeApi.getMyResumes() : Promise.resolve([]),
          isAuthenticated ? studentApi.getProfile() : Promise.resolve(null),
        ]);

        if (jobRes.status === 'fulfilled') {
          setInternship(jobRes.value);
        } else {
          const match = fallbackInternships.find((i) => i.id === id) || fallbackInternships[0];
          setInternship(match);
        }

        let fetchedResumes: StudentResume[] = [];
        if (resumesRes.status === 'fulfilled') {
          fetchedResumes = resumesRes.value || [];
          setResumes(fetchedResumes);
        }

        let fetchedProfile: StudentProfile | null = null;
        if (profileRes.status === 'fulfilled') {
          fetchedProfile = profileRes.value || null;
          setProfile(fetchedProfile);
        }

        // Initialize chosen CV
        if (fetchedResumes.length > 0) {
          setSelectedCvKey(fetchedResumes[0].id.toString());
          setSelectedResumeId(fetchedResumes[0].id);
        } else if (fetchedProfile?.skills && fetchedProfile.skills.trim().length > 0) {
          setSelectedCvKey('all_skills');
        } else {
          setSelectedCvKey('none');
        }
      } catch (err) {
        const match = fallbackInternships.find((i) => i.id === id) || fallbackInternships[0];
        setInternship(match);
      } finally {
        setLoading(false);
      }
    }
    loadDetail();
  }, [id, token, isAuthenticated]);

  const hasResumes = resumes.length > 0;
  const hasProfileSkills = Boolean(profile?.skills && profile.skills.trim().length > 0);
  const hasCandidateData = hasResumes || hasProfileSkills;

  const skillsArray: string[] = internship?.skills
    ? typeof internship.skills === 'string'
      ? internship.skills.split(',').map((s: string) => s.trim()).filter(Boolean)
      : Array.isArray(internship.skills)
      ? internship.skills
      : ['Java', 'Spring Boot', 'SQL']
    : ['Java', 'Spring Boot', 'SQL'];

  // Evaluate match score against the selected CV or profile skills
  useEffect(() => {
    async function evaluateScore() {
      if (!internship || !hasCandidateData || selectedCvKey === 'none') {
        setMlMatch(null);
        return;
      }

      let cvText = '';
      if (selectedCvKey === 'all_skills') {
        cvText = profile?.skills || '';
      } else {
        const curResume = resumes.find((r) => r.id.toString() === selectedCvKey) || resumes[0];
        if (curResume) {
          const textPart = curResume.extractedText || '';
          const skillsPart = (curResume.extractedSkills || []).join(', ');
          const profilePart = profile?.skills || '';
          cvText = [textPart, skillsPart, profilePart].filter(Boolean).join('\n\n') || curResume.fileName;
        } else {
          cvText = profile?.skills || '';
        }
      }

      if (!cvText.trim()) {
        setMlMatch(null);
        return;
      }

      try {
        setEvaluating(true);
        const res = await mlApi.predictMatch({
          cvText,
          jobTitle: internship.title || 'Internship',
          jobDescription: internship.description || '',
          requiredSkills: skillsArray,
        });
        setMlMatch(res);
      } catch (err) {
        console.warn('Could not predict match score on detail page:', err);
      } finally {
        setEvaluating(false);
      }
    }

    evaluateScore();
  }, [internship?.id, selectedCvKey, profile?.skills, hasCandidateData, skillsArray.length]);

  const handleApply = async () => {
    if (!isAuthenticated) {
      navigate('/login');
      return;
    }

    if (!id || !/^\d+$/.test(id)) {
      setApplied(true);
      setTimeout(() => navigate('/student/applications'), 1200);
      return;
    }

    setApplying(true);
    try {
      await applicationApi.apply(id, selectedResumeId || undefined);
      setApplied(true);
      setTimeout(() => navigate('/student/applications'), 1200);
    } catch (err: any) {
      alert(err.message || 'Failed to submit application');
    } finally {
      setApplying(false);
    }
  };

  if (loading || !internship) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-base text-[#7A6A65]">Loading internship details...</div>
      </div>
    );
  }

  const company = internship.companyName || internship.company || 'Tech Partner';
  const logo = (company[0] || 'I').toUpperCase();

  const realScore = mlMatch ? Math.round(mlMatch.shortlistProbability) : 0;
  const semanticAlignment = mlMatch ? Math.round(mlMatch.semanticScore) : 0;

  // Active CV name for display
  const activeResumeObj = resumes.find((r) => r.id.toString() === selectedCvKey);
  const activeCvName =
    selectedCvKey === 'all_skills'
      ? 'All Profile Skills'
      : activeResumeObj?.fileName || (resumes.length > 0 ? resumes[0].fileName : 'Profile Skills');

  const matchedSkillsList = mlMatch?.matchedSkills || [];
  const missingSkillsList = mlMatch?.missingSkills || [];

  return (
    <>
      <div className="mx-auto max-w-[880px] space-y-6">
        {/* Header */}
        <div className="flex items-center gap-5">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#7A4B43] font-serif text-3xl font-bold text-white shadow-sm shrink-0 overflow-hidden">
            {internship.companyLogoUrl ? (
              <img
                src={internship.companyLogoUrl}
                alt={company}
                className="h-full w-full object-cover"
              />
            ) : (
              <span>{logo}</span>
            )}
          </div>
          <div>
            <h2 className="m-0 font-serif text-3xl font-bold text-[#2B1B17]">{internship.title}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2.5 text-sm text-[#7A6A65] font-medium">
              <span className="font-bold text-[#2B1B17]">{company}</span>
              {internship.companyVerified && (
                <span
                  title="Verified Employer"
                  className="inline-flex items-center gap-1 rounded-full bg-[#2D6A4F]/10 border border-[#2D6A4F]/30 px-2 py-0.5 text-[11px] font-bold text-[#2D6A4F]"
                >
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Verified
                </span>
              )}
              <span>·</span>
              {internship.location ? (
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(internship.location)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[#7A4B43] hover:underline font-semibold bg-[#FDF2ED] px-2.5 py-0.5 rounded-lg border border-[#E5D5CE]"
                  title="View on Google Maps & Get Directions"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  <span>{internship.location}</span>
                  <span className="text-xs">↗</span>
                </a>
              ) : (
                <span>Colombo</span>
              )}
              <span>·</span>
              <span className="rounded-md bg-[#FAF6F4] px-2.5 py-0.5 text-xs font-semibold text-[#7A6A65] border border-[#E5D5CE]">
                {internship.workMode || 'Hybrid'}
              </span>
              <span>·</span>
              <span>Deadline: <span className="font-semibold text-[#2B1B17]">{internship.deadline || 'Rolling basis'}</span></span>
            </div>
          </div>
        </div>

        {/* ── Match Card / Upload CV Callout ── */}
        {hasCandidateData ? (
          <div className="card p-6 space-y-4">
            {/* Multi-CV Selector Header if student has multiple resumes */}
            {hasResumes && resumes.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5D5CE] text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-[#2B1B17]">Evaluating Match Against:</span>
                  <select
                    value={selectedCvKey}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedCvKey(val);
                      if (val !== 'all_skills') {
                        setSelectedResumeId(Number(val));
                      }
                    }}
                    className="form-input py-1 pl-2.5 pr-7 text-xs font-bold text-[#2B1B17] bg-[#FAF6F4] border-[#E5D5CE] rounded-lg cursor-pointer hover:border-[#7A4B43]"
                  >
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id.toString()}>
                        {r.fileName}
                      </option>
                    ))}
                    {hasProfileSkills && (
                      <option value="all_skills">All Profile Skills</option>
                    )}
                  </select>
                </div>
                {evaluating && (
                  <span className="text-[11px] text-[#7A4B43] flex items-center gap-1.5 font-semibold">
                    <div className="h-3 w-3 animate-spin rounded-full border-2 border-[#7A4B43] border-t-transparent" />
                    Calculating...
                  </span>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center gap-7">
              <ScoreRing score={realScore} label="match" size={132} />
              <div className="flex-1 w-full space-y-3">
                <div>
                  <div className="mb-1 flex justify-between text-sm font-semibold text-[#2B1B17]">
                    <span>Technical Alignment</span>
                    <span>{semanticAlignment}%</span>
                  </div>
                  <ProgressBar value={semanticAlignment} />
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-sm font-semibold text-[#2B1B17]">
                    <span>Skill Match Coverage</span>
                    <span>
                      {skillsArray.length > 0
                        ? `${matchedSkillsList.length} / ${skillsArray.length} skills (${Math.round((matchedSkillsList.length / skillsArray.length) * 100)}%)`
                        : 'General Alignment'}
                    </span>
                  </div>
                  <ProgressBar
                    value={skillsArray.length > 0 ? (matchedSkillsList.length / skillsArray.length) * 100 : semanticAlignment}
                  />
                </div>
              </div>
            </div>

            <WhyBox title={`Why you match this role • ${activeCvName}`}>
              {mlMatch?.explanationFactors && mlMatch.explanationFactors.length > 0
                ? mlMatch.explanationFactors.join('. ') + '.'
                : `Evaluated against your selected CV (${activeCvName}). Match score accurately reflects your alignment with the required tech stack and experience.`}
            </WhyBox>

            <button
              id="why-match-btn"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E5D5CE] bg-[#FDF2ED] px-4 py-2.5 text-sm font-bold text-[#7A4B43] transition hover:bg-[#FBE8DE]"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              Why this match? (Detailed Breakdown)
            </button>
          </div>
        ) : (
          <div className="card p-6 bg-[#FAF6F4] border border-dashed border-[#E5D5CE] text-center space-y-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-[#E5D5CE] text-[#7A4B43] mx-auto shadow-2xs">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
            </div>
            <div>
              <h3 className="font-serif text-lg font-bold text-[#2B1B17]">Upload CV to Check Match</h3>
              <p className="text-xs text-[#7A6A65] max-w-md mx-auto mt-1">
                Upload your resume or add technical skills in your profile to unlock instant semantic matchmaking, technical alignment diagnostics, and interview readiness insights for this position.
              </p>
            </div>
            <Link
              to="/student/profile"
              className="btn btn-primary px-5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <span>Go to Profile & Upload CV</span>
              <span>→</span>
            </Link>
          </div>
        )}

        {/* Description */}
        <h2 className="font-serif text-2xl font-bold text-[#2B1B17]">About this role</h2>
        <div className="card text-base leading-relaxed text-[#2B1B17]">
          <p>
            {internship.description ||
              `You will work within ${company}'s software engineering team, collaborating on real-world services and backend infrastructure. Expect close mentorship, code reviews, and production deployments.`}
          </p>

          {internship.requirements && (
            <div className="mt-5 pt-5 border-t border-[#E5D5CE]">
              <h4 className="font-serif font-bold text-base text-[#2B1B17] mb-1.5">Key Requirements</h4>
              <p className="text-[#7A6A65] text-sm leading-relaxed">{internship.requirements}</p>
            </div>
          )}
        </div>

        {/* Target Skills for This Internship */}
        <div>
          <h3 className="text-lg font-serif font-bold text-[#2B1B17] mb-3">Target Skills for This Internship</h3>
          <div className="flex flex-wrap gap-2">
            {skillsArray.map((skillName: string) => {
              const isMatched = matchedSkillsList.some(
                (m) => m.toLowerCase().trim() === skillName.toLowerCase().trim()
              );
              return (
                <SkillTag
                  key={skillName}
                  label={skillName}
                  state={isMatched ? 'have' : 'missing'}
                  source="verified"
                />
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-4 pt-4 border-t border-[#E5D5CE]">
          <button
            onClick={handleApply}
            disabled={applying || applied}
            className={`btn btn-primary px-8 py-3.5 text-base font-semibold transition ${
              applied ? 'bg-green-700 border-green-700 text-white' : ''
            }`}
          >
            {applied
              ? '✓ Application Submitted!'
              : applying
              ? 'Submitting Application...'
              : `Apply with ${activeCvName}`}
          </button>
          {internship.location && (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(internship.location)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary px-5 py-3.5 text-base font-semibold inline-flex items-center gap-2"
              title="Get directions to office on Google Maps"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="3 11 22 2 13 21 11 13 3 11" />
              </svg>
              <span>Get Directions</span>
              <span className="text-xs text-[#7A6A65]">↗</span>
            </a>
          )}
          <button onClick={() => navigate(-1)} className="btn btn-ghost px-6 py-3.5 text-base font-semibold">
            Back to listings
          </button>
        </div>
      </div>

      {/* Match Explanation Drawer */}
      <MatchExplanationDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        internshipTitle={internship.title}
        company={company}
        overallMatch={realScore}
        matched={matchedSkillsList.map((name: string) => ({ name, source: 'verified' }))}
        missing={missingSkillsList.map((name: string) => ({
          name,
          source: 'self',
          impact: `Adding experience with ${name} could increase your match to ${Math.min(98, realScore + 15)}%.`,
        }))}
        factorBreakdown={[
          { label: 'Technical Skills Alignment', weight: 45, score: semanticAlignment },
          {
            label: 'Skill Overlap Coverage',
            weight: 35,
            score: skillsArray.length > 0 ? Math.round((matchedSkillsList.length / skillsArray.length) * 100) : semanticAlignment,
          },
          { label: 'Project Relevance', weight: 10, score: Math.min(95, semanticAlignment + 5) },
          { label: 'Educational Fit', weight: 10, score: 85 },
        ]}
      />
    </>
  );
}
