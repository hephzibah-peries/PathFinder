import { useState, useEffect } from 'react';
import { NavLink, Outlet, Link, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { companyApi, CompanyProfile } from '../services/api';

const navItems = [
  {
    to: '/company/profile',
    label: 'Company Profile',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 21h18" />
        <path d="M5 21V7l8-4v18" />
        <path d="M19 21V11l-6-4" />
        <line x1="9" y1="9" x2="9" y2="9.01" />
        <line x1="9" y1="13" x2="9" y2="13.01" />
        <line x1="9" y1="17" x2="9" y2="17.01" />
      </svg>
    ),
  },
  {
    to: '/company/internships',
    label: 'Manage Internships',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
        <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
      </svg>
    ),
  },
  {
    to: '/company/applicants',
    label: 'Applicants & Shortlists',
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    ),
  },
];

export default function CompanyLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  // Defense-in-depth: If authenticated with non-company role, redirect to student portal
  if (user && user.role !== 'COMPANY' && user.role !== 'ADMIN') {
    return <Navigate to="/student" replace />;
  }
  const [profile, setProfile] = useState<CompanyProfile | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const storageKey = `company_logo_${user?.email || 'default'}`;
    const savedLogo = localStorage.getItem(storageKey);
    if (savedLogo) {
      setLogoUrl(savedLogo);
      setImgError(false);
    }

    companyApi
      .getProfile()
      .then((data) => {
        if (isMounted && data) {
          setProfile(data);
          if (data.logoUrl) {
            setLogoUrl(data.logoUrl);
            setImgError(false);
            localStorage.setItem(storageKey, data.logoUrl);
          } else {
            setLogoUrl(null);
            localStorage.removeItem(storageKey);
          }
        }
      })
      .catch(() => {
        // Silently keep default user info
      });

    const handleProfileUpdate = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (detail) {
        if (detail.logoUrl !== undefined) {
          setLogoUrl(detail.logoUrl);
          setImgError(false);
        }
        if (detail.companyName !== undefined) {
          setProfile((prev) =>
            prev
              ? { ...prev, companyName: detail.companyName }
              : ({ companyName: detail.companyName } as CompanyProfile)
          );
        }
      } else {
        const currentLogo = localStorage.getItem(storageKey);
        setLogoUrl(currentLogo);
        setImgError(false);
      }
    };

    window.addEventListener('company-profile-updated', handleProfileUpdate);
    window.addEventListener('storage', handleProfileUpdate);

    return () => {
      isMounted = false;
      window.removeEventListener('company-profile-updated', handleProfileUpdate);
      window.removeEventListener('storage', handleProfileUpdate);
    };
  }, [user?.email]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const companyDisplayName =
    profile?.companyName?.trim() ||
    user?.name?.trim() ||
    (user?.email ? user.email.split('@')[0] : 'Corporate Partner');

  const displayRole = user?.role ? user.role.replace('ROLE_', '') : 'COMPANY';

  const initials = companyDisplayName
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || 'CO';

  const isItemActive = (itemTo: string) => {
    if (itemTo === '/company/profile') {
      return (
        location.pathname === '/company' ||
        location.pathname === '/company/' ||
        location.pathname.startsWith('/company/profile')
      );
    }
    if (itemTo === '/company/internships') {
      return (
        location.pathname === '/company/internships' ||
        location.pathname.startsWith('/company/internships/')
      );
    }
    return location.pathname.startsWith(itemTo);
  };

  return (
    <div className="flex min-h-screen bg-[#FAF6F4] text-[#2B1B17]">
      {/* ── Sidebar ── */}
      <aside className="sidebar">
        <Link to="/" className="sidebar-brand group">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#7A4B43] text-white shadow-sm group-hover:scale-105 transition-transform">
            <span className="font-serif font-black text-white text-2xl">P</span>
          </div>
          <div className="leading-tight">
            <span className="font-serif text-xl font-bold tracking-tight text-[#2B1B17]">
              Path<span className="text-[#7A4B43]">Finder</span>
            </span>
          </div>
        </Link>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const active = isItemActive(item.to);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={`sidebar-item group ${active ? 'sidebar-item-active' : ''}`}
              >
                <span className="transition-transform group-hover:scale-110">{item.icon}</span>
                <span className="text-[15px] font-semibold">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="flex items-center gap-3 min-w-0">
            {logoUrl && !imgError ? (
              <img
                src={logoUrl}
                alt={companyDisplayName}
                onError={() => setImgError(true)}
                className="h-10 w-10 shrink-0 rounded-xl object-cover border border-[#E5D5CE] shadow-xs"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF2ED] border border-[#E5D5CE] text-sm font-bold text-[#7A4B43] shadow-xs">
                {initials}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-[#2B1B17]" title={companyDisplayName}>
                {companyDisplayName}
              </div>
              <div className="truncate text-xs text-[#7A6A65]" title={user?.email || displayRole}>
                {user?.email || displayRole}
              </div>
              <div className="mt-1">
                <span className="inline-flex items-center rounded-full border border-[#E5D5CE] bg-[#FDF2ED] px-2 py-0.5 text-[10px] font-bold tracking-wider text-[#7A4B43]">
                  COMPANY PORTAL
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="mt-3.5 w-full flex items-center justify-center gap-2 rounded-xl border border-[#E5D5CE] bg-white px-3 py-2 text-xs font-semibold text-[#7A6A65] shadow-2xs hover:bg-[#F2E8E4] hover:text-rose-600 hover:border-rose-200 transition-all"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* ── Main content wrapper ── */}
      <div className="ml-[270px] flex-1 flex flex-col min-h-screen">
        {/* Page body */}
        <main className="flex-1 p-8">
          <div className="mx-auto max-w-7xl animate-fade-in">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
