import { useState, useEffect, useRef } from 'react';
import { SectionTitle } from '../../components/ui';
import { companyApi, CompanyProfile as CompanyProfileType } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

// Compress and resize image client-side to max 512x512 (preserving aspect ratio & transparency)
const compressImage = (file: File, maxDimension = 512, quality = 0.85): Promise<File> => {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !window.FileReader || !window.HTMLCanvasElement) {
      return resolve(file);
    }

    const reader = new FileReader();
    reader.onerror = () => resolve(file);
    reader.onload = (readerEvent) => {
      const img = new Image();
      img.onerror = () => resolve(file);
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          return resolve(file);
        }

        let mimeType = file.type || 'image/jpeg';
        if (!/^image\/(png|webp|jpe?g)$/i.test(mimeType)) {
          mimeType = 'image/jpeg';
        }

        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              return resolve(file);
            }
            const compressedFile = new File([blob], file.name, {
              type: mimeType,
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          mimeType,
          quality
        );
      };

      if (readerEvent.target?.result) {
        img.src = readerEvent.target.result as string;
      } else {
        resolve(file);
      }
    };

    reader.readAsDataURL(file);
  });
};

export default function CompanyProfile() {
  const { user } = useAuth();
  const [profile, setProfile] = useState<CompanyProfileType | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Logo / Profile Image State & Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modalFileInputRef = useRef<HTMLInputElement>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Load persisted logo from localStorage as instant fallback on mount
  useEffect(() => {
    const storageKey = `company_logo_${user?.email || 'default'}`;
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      setLogoUrl(saved);
    }
  }, [user?.email]);

  const handleLogoFile = async (file: File) => {
    if (!file) return;
    if (!file.type.match(/^image\/(png|jpe?g|webp)$/i)) {
      alert('Please upload a valid image file (.png, .jpg, .jpeg, or .webp).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('File size exceeds 10MB. Please select a smaller photo.');
      return;
    }

    setUploadingLogo(true);
    try {
      const compressedFile = await compressImage(file);
      const updated = await companyApi.uploadLogo(compressedFile);
      setProfile(updated);
      const newLogo = updated.logoUrl || null;
      setLogoUrl(newLogo);
      const storageKey = `company_logo_${user?.email || 'default'}`;
      if (newLogo) {
        localStorage.setItem(storageKey, newLogo);
      } else {
        localStorage.removeItem(storageKey);
      }
      window.dispatchEvent(
        new CustomEvent('company-profile-updated', {
          detail: { logoUrl: newLogo, companyName: updated.companyName }
        })
      );
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Failed to upload company logo';
      alert(errorMsg);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = async () => {
    setUploadingLogo(true);
    try {
      const updated = await companyApi.removeLogo();
      setProfile(updated);
      setLogoUrl(null);
      const storageKey = `company_logo_${user?.email || 'default'}`;
      localStorage.removeItem(storageKey);
      window.dispatchEvent(
        new CustomEvent('company-profile-updated', {
          detail: { logoUrl: null, companyName: updated.companyName }
        })
      );
    } catch (err: any) {
      const errorMsg = err?.response?.data?.message || err?.message || 'Failed to remove company logo';
      alert(errorMsg);
    } finally {
      setUploadingLogo(false);
    }
  };

  // Edit Modal State
  const [isEditing, setIsEditing] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [saving, setSaving] = useState(false);

  // Domain OTP Verification State
  const [verifyStep, setVerifyStep] = useState<1 | 2>(1);
  const [workEmail, setWorkEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifySuccess, setVerifySuccess] = useState<string | null>(null);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await companyApi.getProfile();
      setProfile(data);
      setCompanyName(data.companyName || '');
      setIndustry(data.industry || '');
      setDescription(data.description || '');
      setWebsite(data.website || '');
      if (data.logoUrl) {
        setLogoUrl(data.logoUrl);
        const storageKey = `company_logo_${user?.email || 'default'}`;
        localStorage.setItem(storageKey, data.logoUrl);
      } else {
        setLogoUrl(null);
        const storageKey = `company_logo_${user?.email || 'default'}`;
        localStorage.removeItem(storageKey);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load company profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchProfile();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await companyApi.updateProfile({
        companyName,
        industry,
        description,
        website,
        logoUrl: logoUrl || undefined,
      });
      setProfile(updated);
      if (updated.logoUrl !== undefined) {
        setLogoUrl(updated.logoUrl || null);
      }
      setError(null);
      setIsEditing(false);
      window.dispatchEvent(
        new CustomEvent('company-profile-updated', {
          detail: { companyName: updated.companyName, logoUrl: updated.logoUrl }
        })
      );
    } catch (err: any) {
      alert(err.message || 'Failed to update company profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setVerifyError(null);
    setVerifySuccess(null);
    setDevOtpHint(null);
    if (!workEmail.trim()) {
      setVerifyError('Please enter your corporate work email.');
      return;
    }
    setOtpSending(true);
    try {
      const res = await companyApi.sendDomainOtp(workEmail.trim());
      setVerifySuccess(res.message || 'Verification code sent!');
      if (res.devFallbackOtp) {
        setDevOtpHint(res.devFallbackOtp);
      }
      setVerifyStep(2);
    } catch (err: any) {
      setVerifyError(err.message || 'Failed to send verification code.');
    } finally {
      setOtpSending(false);
    }
  };

  const handleConfirmOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setVerifyError(null);
    setVerifySuccess(null);
    if (!otpCode.trim() || otpCode.trim().length < 6) {
      setVerifyError('Please enter the 6-digit verification code.');
      return;
    }
    setOtpVerifying(true);
    try {
      const updated = await companyApi.confirmDomainOtp(otpCode.trim(), workEmail.trim());
      setProfile(updated);
      setVerifySuccess('Domain successfully verified! You are now a Verified Employer.');
      setDevOtpHint(null);
      setOtpCode('');
      setVerifyStep(1);
    } catch (err: any) {
      setVerifyError(err.message || 'Invalid or expired verification code.');
    } finally {
      setOtpVerifying(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-base text-[#7A6A65]">Loading company profile from backend...</div>
      </div>
    );
  }

  const name = profile?.companyName || user?.email?.split('@')[0] || 'Company Profile';
  const avatar = name.substring(0, 2).toUpperCase();
  const isVerified = Boolean(profile?.verified);

  return (
    <div className="mx-auto max-w-[880px]">
      {error && (
        <div className="mb-4 rounded-xl bg-[#FDF2ED] p-4 text-sm font-semibold text-[#7A4B43] border border-[#E5D5CE]">
          Note: {error} (Displaying local draft mode)
        </div>
      )}

      <div className="card flex items-center justify-between bg-gradient-to-br from-[#FAF6F4] to-white">
        <div className="flex items-center gap-5">
          {/* Avatar Box with Logo / Initials Badge and Upload Overlay */}
          <div className="relative group">
            <div
              onClick={() => fileInputRef.current?.click()}
              className="relative flex h-20 w-20 flex-shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full bg-[#7A4B43] text-2xl font-bold text-white shadow-sm border-2 border-[#E5D5CE] transition-all hover:ring-2 hover:ring-[#7A4B43]/40"
              title="Click to upload or change company logo"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{avatar}</span>
              )}

              {/* Hover Camera Overlay */}
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-white">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
                <span className="text-[10px] font-bold text-white mt-0.5">Upload</span>
              </div>

              {/* Uploading Spinner Overlay */}
              {uploadingLogo && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-[11px] font-bold">
                  Saving...
                </div>
              )}
            </div>

            {/* Corner camera indicator badge */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingLogo}
              className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-white border border-[#E5D5CE] text-[#7A4B43] shadow-xs hover:bg-[#FDF2ED] transition-colors disabled:opacity-50"
              title="Change logo"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </button>

            {logoUrl && (
              <button
                type="button"
                onClick={handleRemoveLogo}
                disabled={uploadingLogo}
                className="mt-1.5 text-center w-full text-[11px] font-semibold text-rose-600 hover:text-rose-700 hover:underline block"
                title="Remove company logo"
              >
                Remove
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/jpg,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleLogoFile(file);
              e.target.value = '';
            }}
          />
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="m-0 font-serif text-3xl font-bold text-[#2B1B17]">{name}</h1>
              {isVerified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#2D6A4F]/10 border border-[#2D6A4F]/30 px-3 py-1 text-xs font-bold text-[#2D6A4F]">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  Verified Employer
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#D97706]/10 border border-[#D97706]/30 px-3 py-1 text-xs font-bold text-[#D97706]">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="16" x2="12" y2="12" />
                    <line x1="12" y1="8" x2="12.01" y2="8" />
                  </svg>
                  Unverified Employer
                </span>
              )}
            </div>
            <p className="mt-1 text-base text-[#7A6A65] font-semibold">
              {profile?.industry || 'Industry not specified'}
            </p>
            {(profile?.email || user?.email) && (
              <p className="text-sm text-[#7A6A65] mt-0.5">
                {profile?.email || user?.email}
              </p>
            )}
            {profile?.website && (
              <a
                href={profile.website.startsWith('http') ? profile.website : `https://${profile.website}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 block text-sm font-bold text-[#7A4B43] hover:underline"
              >
                {profile.website.replace(/^https?:\/\//, '')}
              </a>
            )}
          </div>
        </div>
        <button onClick={() => setIsEditing(true)} className="btn btn-secondary shadow-xs">
          Edit Profile
        </button>
      </div>

      <SectionTitle
        title="Company Overview"
        action={
          <button onClick={() => setIsEditing(true)} className="text-sm font-bold text-[#7A4B43] hover:underline">
            Edit
          </button>
        }
      />
      <div className="card">
        <p className="text-base leading-relaxed text-[#2B1B17]">
          {profile?.description ||
            'No company description provided yet. Click "Edit Profile" to tell candidates about your organization, mission, and team.'}
        </p>

        <dl className="mt-6 grid grid-cols-2 gap-5 border-t border-[#E5D5CE] pt-5">
          <div>
            <dt className="text-xs font-bold uppercase tracking-wider text-[#7A6A65]">Industry</dt>
            <dd className="mt-1 text-base font-semibold text-[#2B1B17]">{profile?.industry || 'Not set'}</dd>
          </div>
          <div>
            <dt className="text-xs font-bold uppercase tracking-wider text-[#7A6A65]">Verification Status</dt>
            <dd className="mt-1 text-base font-semibold text-[#2B1B17]">
              {isVerified
                ? `Verified Employer${profile?.verifiedWorkEmail ? ` (${profile.verifiedWorkEmail})` : ''}`
                : 'Unverified — Basic Account'}
            </dd>
          </div>
        </dl>
      </div>

      {/* ── Domain Verification Card (Two-Tier Security) ── */}
      {!isVerified && (
        <div className="card mt-6 border border-[#E5D5CE] bg-white p-6 shadow-xs">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FAF6F4] text-[#7A4B43] border border-[#E5D5CE]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 className="font-serif text-lg font-bold text-[#2B1B17]">Verify Official Company Domain</h3>
              <p className="mt-1 text-sm text-[#7A6A65] leading-relaxed">
                Verify your corporate work email (e.g. recruiter@yourcompany.com) matching your website domain to unlock the <strong>Verified Employer</strong> badge and boost student trust.
              </p>

              {verifySuccess && (
                <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-sm font-semibold text-emerald-800">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-emerald-600">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span>{verifySuccess}</span>
                </div>
              )}

              {verifyError && (
                <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#FDF2ED] border border-[#E5D5CE] p-3.5 text-sm font-semibold text-[#7A4B43]">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <span>{verifyError}</span>
                </div>
              )}

              {!profile?.website?.trim() ? (
                <div className="mt-4 rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-sm font-semibold text-amber-800 flex items-center justify-between gap-3">
                  <span>Please save your company website URL above first.</span>
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="btn btn-secondary text-xs px-3 py-1 shrink-0"
                  >
                    Add Website
                  </button>
                </div>
              ) : (
                <div className="mt-5">
                  {verifyStep === 1 ? (
                    <form onSubmit={handleSendOtp} className="space-y-4">
                      <div>
                        <label className="form-label text-xs uppercase tracking-wider text-[#7A6A65]">
                          Corporate Work Email
                        </label>
                        <div className="mt-1 flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="email"
                            required
                            placeholder={`e.g. recruiter@${profile.website.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] || 'company.com'}`}
                            value={workEmail}
                            onChange={(e) => setWorkEmail(e.target.value)}
                            className="form-input flex-1"
                          />
                          <button
                            type="submit"
                            disabled={otpSending}
                            className="btn btn-primary whitespace-nowrap"
                          >
                            {otpSending ? 'Sending Code...' : 'Send Verification Code'}
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-[#7A6A65]">
                          Must match company domain (<strong>{profile.website.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0]}</strong>). Personal webmail (@gmail, @yahoo, etc.) is rejected.
                        </p>
                      </div>
                    </form>
                  ) : (
                    <form onSubmit={handleConfirmOtp} className="space-y-4">
                      <div>
                        <div className="flex items-center justify-between">
                          <label className="form-label text-xs uppercase tracking-wider text-[#7A6A65]">
                            Enter 6-Digit Verification Code
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setVerifyStep(1);
                              setVerifyError(null);
                              setDevOtpHint(null);
                            }}
                            className="text-xs font-bold text-[#7A4B43] hover:underline"
                          >
                            Change Email
                          </button>
                        </div>

                        <div className="mt-1 flex flex-col sm:flex-row gap-2.5">
                          <input
                            type="text"
                            required
                            maxLength={6}
                            placeholder="123456"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            className="form-input tracking-widest text-center font-mono text-lg font-bold sm:w-48"
                          />
                          <button
                            type="submit"
                            disabled={otpVerifying || otpCode.length < 6}
                            className="btn btn-primary whitespace-nowrap"
                          >
                            {otpVerifying ? 'Verifying...' : 'Verify Code'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendOtp()}
                            disabled={otpSending}
                            className="btn btn-secondary text-xs whitespace-nowrap"
                          >
                            {otpSending ? 'Resending...' : 'Resend Code'}
                          </button>
                        </div>

                        <p className="mt-1 text-xs text-[#7A6A65]">
                          Code sent to <strong>{workEmail}</strong>. Valid for 10 minutes.
                        </p>

                        {devOtpHint && (
                          <div className="mt-2.5 inline-flex items-center gap-2 rounded-lg bg-blue-50 border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-800">
                            <span>(Dev/Demo Mode: Code is <strong>{devOtpHint}</strong>)</span>
                            <button
                              type="button"
                              onClick={() => setOtpCode(devOtpHint)}
                              className="underline hover:text-blue-900 font-bold"
                            >
                              Autofill
                            </button>
                          </div>
                        )}
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Edit Modal ── */}
      {isEditing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2B1B17]/45 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#E5D5CE] bg-white p-7 shadow-xl">
            <h2 className="mb-5 font-serif text-2xl font-bold text-[#2B1B17]">Edit Company Profile</h2>
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {/* Company Logo / Profile Photo Field */}
              <div>
                <label className="form-label">Company Logo / Profile Photo</label>
                <div className="flex items-center gap-4 mt-2">
                  <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#7A4B43] text-xl font-bold text-white border-2 border-[#E5D5CE] shadow-xs">
                    {logoUrl ? (
                      <img src={logoUrl} alt="Logo preview" className="h-full w-full object-cover" />
                    ) : (
                      <span>{avatar}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => modalFileInputRef.current?.click()}
                      className="rounded-lg border border-[#E5D5CE] bg-white px-3.5 py-2 text-xs font-semibold text-[#2B1B17] hover:bg-[#FAF6F4] hover:border-[#D6C1B8] shadow-2xs transition-all"
                    >
                      {logoUrl ? 'Change Photo' : 'Upload Logo'}
                    </button>
                    {logoUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveLogo}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-700 hover:underline transition-colors"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    ref={modalFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/jpg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) handleLogoFile(file);
                      e.target.value = '';
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="form-label">Company Name</label>
                <input
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="form-input"
                  placeholder="e.g. Nimbus Systems"
                />
              </div>

              <div>
                <label className="form-label">Industry</label>
                <input
                  type="text"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                  className="form-input"
                  placeholder="e.g. Technology, Engineering, Banking & Finance, Healthcare, Creative Media"
                />
              </div>

              <div>
                <label className="form-label">Description / About</label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="form-input"
                  placeholder="Describe your company culture, core domains, and internship opportunities..."
                />
              </div>

              <div>
                <label className="form-label">Website</label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="form-input"
                  placeholder="https://example.com"
                />
              </div>

              <div className="mt-6 flex justify-end gap-3 pt-3 border-t border-[#E5D5CE]">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="btn btn-ghost px-5 py-2.5 text-sm font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn btn-primary px-6 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
