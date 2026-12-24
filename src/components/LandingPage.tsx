import { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  HandHeart,
  HeartHandshake,
  Home,
  Lock,
  MapPin,
  Menu,
  MessageSquareText,
  PackageCheck,
  ShieldCheck,
  Siren,
  Stethoscope,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { LANDING_MEDIA } from '../data/demoData';
import type { UserRole } from '../types/khidmat';
import { BrandLogo } from './BrandLogo';
import { SafeImage } from './SafeImage';
import { AnimatedCounter, Reveal } from './ui/MotionPrimitives';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register', preselectedRole?: Exclude<UserRole, 'admin'>) => void;
}

const IMPACT_COUNTERS = [
  { value: 8, suffix: '', label: 'Karachi Districts', sub: 'Korangi to Keamari' },
  { value: 12400, suffix: '+', label: 'Household Target', sub: 'Rations & medical kits' },
  { value: 420, suffix: '+', label: 'Volunteer Capacity', sub: 'Neighborhood dispatch' },
  { value: 100, suffix: '%', label: 'Human Reviewed', sub: 'Zero auto-rejections' },
];

const WORKFLOW_STEPS = [
  {
    number: '01',
    icon: MessageSquareText,
    title: 'Guided Intake',
    description: 'Request aid in English, Urdu, or Roman Urdu with private household records.',
  },
  {
    number: '02',
    icon: ShieldCheck,
    title: 'Human Matching',
    description: 'Verified organizations match nearby stock under caseworker oversight.',
  },
  {
    number: '03',
    icon: HandHeart,
    title: 'Local Dispatch',
    description: 'Trusted volunteers accept pickups and confirm respectful doorstep handoff.',
  },
];

const PLATFORM_PILLARS = [
  {
    icon: MessageSquareText,
    title: 'Multilingual AI Guidance',
    description: 'Instant help in English, Urdu script, and Roman Urdu.',
  },
  {
    icon: PackageCheck,
    title: 'Real-Time Stock Tracking',
    description: 'District-level inventory across food, medicine, and kits.',
  },
  {
    icon: Lock,
    title: 'Privacy-First Architecture',
    description: 'Personal data stays isolated under strict access rules.',
  },
  {
    icon: ShieldCheck,
    title: 'Mandatory Human Oversight',
    description: 'No application is ever rejected automatically by AI.',
  },
];

const ROLE_PORTALS: {
  role: UserRole;
  title: string;
  tagline: string;
  cta: string;
  icon: typeof Users;
}[] = [
  {
    role: 'beneficiary',
    title: 'Beneficiary',
    tagline: 'Request aid, track status, and chat in your language.',
    cta: 'Get Assistance',
    icon: Users,
  },
  {
    role: 'volunteer',
    title: 'Volunteer',
    tagline: 'Accept verified nearby deliveries and log impact.',
    cta: 'Join as Volunteer',
    icon: HandHeart,
  },
  {
    role: 'organization',
    title: 'Welfare Organization',
    tagline: 'Manage stock, verify cases, and dispatch teams.',
    cta: 'Register Organization',
    icon: Building2,
  },
  {
    role: 'admin',
    title: 'Administrator',
    tagline: 'Citywide analytics, needs map, and queue governance.',
    cta: 'Coordinator Sign In',
    icon: ShieldCheck,
  },
];

const DISTRICT_HIGHLIGHTS = [
  { name: 'Korangi', focus: 'Food Rations' },
  { name: 'Lyari', focus: 'Medical Care' },
  { name: 'Orangi', focus: 'Education Kits' },
  { name: 'Malir', focus: 'Emergency Water' },
  { name: 'Gulshan', focus: 'Clinic Referrals' },
  { name: 'Keamari', focus: 'Shelter Repair' },
];

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinks = [
    { id: 'how-it-works', label: 'How It Works' },
    { id: 'features', label: 'Features' },
    { id: 'impact', label: 'Impact' },
    { id: 'roles', label: 'Roles' },
    { id: 'about', label: 'About' },
  ];

  // Scroll smoothly to landing section without hijacking router hash URL
  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    if (id === 'top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-[#081426] text-[#F8FAFC] relative overflow-x-clip">
      {/* Subtle Ambient Background Aura */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="animate-aurora absolute -top-40 left-1/4 w-[620px] h-[620px] rounded-full bg-[#12B8A6]/12 blur-[130px]" />
        <div
          className="animate-aurora absolute top-[42%] -right-32 w-[520px] h-[520px] rounded-full bg-[#42D9E8]/10 blur-[120px]"
          style={{ animationDelay: '-6s' }}
        />
      </div>

      {/* Sticky Glass Navigation Bar (Strict 3-Zone Contract) */}
      <header className="sticky top-0 z-40 w-full h-16 bg-[#081426]/86 backdrop-blur-xl border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-full flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => scrollToSection('top')}
            className="shrink-0 whitespace-nowrap cursor-pointer"
            aria-label="Khidmat AI home"
          >
            <BrandLogo variant="light" size="md" />
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-300">
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="hover:text-[#42D9E8] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {link.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-4 py-2 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg hover:brightness-110 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-[#12B8A6]/20"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="md:hidden p-2 text-slate-300 hover:text-white cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-b border-white/10 bg-[#081426]/98 backdrop-blur-xl px-4 py-4 space-y-1.5 max-h-[calc(100dvh-4rem)] overflow-y-auto">
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="block w-full text-left py-2.5 px-2 text-sm font-medium text-slate-200 hover:text-[#42D9E8] rounded-lg hover:bg-white/5 cursor-pointer"
              >
                {link.label}
              </button>
            ))}
            <div className="pt-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('register', 'beneficiary');
                }}
                className="py-2.5 text-xs font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-lg cursor-pointer"
              >
                Get Assistance
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAuth('register', 'volunteer');
                }}
                className="py-2.5 text-xs font-semibold text-white border border-white/15 bg-white/5 rounded-lg cursor-pointer"
              >
                Join Volunteer
              </button>
            </div>
          </nav>
        )}
      </header>

      <main id="top" className="relative z-10">
        {/* 1. FULL-WIDTH PHOTOGRAPHIC HERO */}
        <section className="relative min-h-[600px] lg:min-h-[680px] flex items-center overflow-hidden border-b border-white/[0.08]">
          <div className="absolute inset-0">
            <SafeImage
              src={LANDING_MEDIA.hero}
              alt="Karachi welfare volunteers coordinating humanitarian aid boxes with digital maps in a twilight logistics hub"
              loading="eager"
              className="w-full h-full object-cover object-center scale-[1.02]"
              fallbackIcon={<HeartHandshake className="w-12 h-12" />}
              fallbackLabel="Karachi Community Welfare Network"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#081426]/95 via-[#081426]/82 to-[#081426]/48" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#081426] via-transparent to-[#081426]/35" />
          </div>

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-20 lg:py-28 w-full">
            <div className="max-w-2xl animate-fade-up">
              <p className="text-sm font-medium text-[#42D9E8] tracking-wide mb-4">
                Intelligent Community Welfare Network · Karachi
              </p>
              <h1
                className="text-4xl sm:text-5xl lg:text-[64px] font-bold tracking-tight text-[#F8FAFC] leading-[1.04]"
                style={{ textWrap: 'balance' }}
              >
                Technology That{' '}
                <span className="bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] bg-clip-text text-transparent">
                  Connects Humanity.
                </span>
              </h1>
              <p className="mt-6 text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                One trusted platform linking Karachi households, verified welfare organizations, and
                local volunteers — with multilingual AI guidance and human review on every case.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'beneficiary')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all shadow-xl shadow-[#12B8A6]/25 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Get Assistance
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'volunteer')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-[#F8FAFC] bg-white/[0.07] hover:bg-white/[0.12] border border-white/20 backdrop-blur-md rounded-xl transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Join as Volunteer
                </button>
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
                <span>English · Roman Urdu · اردو</span>
                <span aria-hidden="true">·</span>
                <span>Privacy-Protected Records</span>
                <span aria-hidden="true">·</span>
                <span>Human Verified Decisions</span>
              </div>
            </div>
          </div>
        </section>

        {/* 2. ANIMATED IMPACT STATISTICS STRIP */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 -mt-8 sm:-mt-12 relative z-20">
          <Reveal>
            <div className="glass-panel rounded-2xl p-6 sm:p-8 grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
              {IMPACT_COUNTERS.map((item) => (
                <div key={item.label} className="space-y-1">
                  <div className="font-mono text-3xl sm:text-4xl font-semibold bg-gradient-to-r from-[#F8FAFC] to-[#42D9E8] bg-clip-text text-transparent">
                    <AnimatedCounter value={item.value} suffix={item.suffix} />
                  </div>
                  <div className="text-sm font-semibold text-[#F8FAFC]">{item.label}</div>
                  <div className="text-xs text-slate-400">{item.sub}</div>
                </div>
              ))}
            </div>
            <p className="mt-2.5 text-right text-[11px] text-slate-500">
              Projected illustrative network capacity across eight Karachi districts.
            </p>
          </Reveal>
        </section>

        {/* 3. VISUAL HOW IT WORKS */}
        <section id="how-it-works" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 py-24">
          <Reveal>
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
              <div className="max-w-xl">
                <p className="text-sm font-medium text-[#42D9E8] mb-2">How It Works</p>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F8FAFC]" style={{ textWrap: 'balance' }}>
                  Three steps from request to verified delivery.
                </h2>
              </div>
              <p className="text-sm text-slate-400 max-w-xs">
                Built to replace scattered messages with calm, transparent coordination.
              </p>
            </div>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
            {WORKFLOW_STEPS.map(({ number, icon: Icon, title, description }, idx) => (
              <Reveal key={number} delayMs={idx * 90}>
                <div className="glass-card glass-card-interactive rounded-2xl p-7 h-full flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-6">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#12B8A6]/25 to-[#42D9E8]/10 border border-[#42D9E8]/25 flex items-center justify-center text-[#42D9E8]">
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="font-mono text-sm font-medium text-slate-500 tabular-nums">
                        {number}
                      </span>
                    </div>
                    <h3 className="text-lg font-semibold text-[#F8FAFC]">{title}</h3>
                    <p className="mt-2 text-sm text-slate-400 leading-relaxed">{description}</p>
                  </div>
                  <div className="mt-6 h-px w-full bg-gradient-to-r from-[#12B8A6]/45 via-white/10 to-transparent" />
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* 4. PHOTOGRAPHIC FEATURES & WELFARE BENTO */}
        <section id="features" className="scroll-mt-20 py-24 border-y border-white/[0.07] bg-[#0B1B30]/45 bg-grid-subtle">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-14">
            <Reveal>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="max-w-2xl">
                  <p className="text-sm font-medium text-[#42D9E8] mb-2">Core Channels</p>
                  <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F8FAFC]" style={{ textWrap: 'balance' }}>
                    Essential relief matched with live district capacity.
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'beneficiary')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#42D9E8] hover:text-[#F8FAFC] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Request Support <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </Reveal>

            {/* Asymmetric Photo Bento Grid */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
              {/* Food Rations Wide Feature */}
              <Reveal className="md:col-span-7">
                <article className="group relative h-[320px] sm:h-[360px] rounded-2xl overflow-hidden border border-white/10 bg-[#0B1B30]">
                  <SafeImage
                    src={LANDING_MEDIA.food}
                    alt="Neatly packed monthly family food ration boxes"
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    fallbackIcon={<Utensils className="w-8 h-8" />}
                    fallbackLabel="Food & Rations"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#081426]/95 via-[#081426]/40 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-6 sm:p-8 flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-[#42D9E8]">Essential Nutrition</span>
                    <h3 className="text-2xl font-bold text-[#F8FAFC]">Food & Monthly Rations</h3>
                    <p className="text-sm text-slate-300 max-w-md">
                      30-day dry ration packs matched directly to verified neighborhood depots.
                    </p>
                  </div>
                </article>
              </Reveal>

              {/* Medical Outreach */}
              <Reveal delayMs={80} className="md:col-span-5">
                <article className="group relative h-[320px] sm:h-[360px] rounded-2xl overflow-hidden border border-white/10 bg-[#0B1B30]">
                  <SafeImage
                    src={LANDING_MEDIA.medicalOutreach}
                    alt="Healthcare coordinators organizing sterile medical supply kits"
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    fallbackIcon={<Stethoscope className="w-8 h-8" />}
                    fallbackLabel="Medical Aid"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#081426]/95 via-[#081426]/38 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-6 sm:p-7 flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-[#42D9E8]">Healthcare Access</span>
                    <h3 className="text-xl font-bold text-[#F8FAFC]">Medicine & Clinics</h3>
                    <p className="text-sm text-slate-300">
                      Prescription refills, cold-chain insulin, and clinic referrals.
                    </p>
                  </div>
                </article>
              </Reveal>

              {/* Education Support */}
              <Reveal delayMs={100} className="md:col-span-5">
                <article className="group relative h-[280px] rounded-2xl overflow-hidden border border-white/10 bg-[#0B1B30]">
                  <SafeImage
                    src={LANDING_MEDIA.education}
                    alt="Teacher mentoring students at a Karachi community study center"
                    className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    fallbackIcon={<BookOpen className="w-8 h-8" />}
                    fallbackLabel="Education"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#081426]/95 via-[#081426]/42 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-6 flex flex-col gap-1">
                    <span className="text-xs font-medium text-[#42D9E8]">Learning Continuity</span>
                    <h3 className="text-xl font-bold text-[#F8FAFC]">Education Support</h3>
                    <p className="text-sm text-slate-300">
                      Textbooks, uniforms, and verified board exam fee grants.
                    </p>
                  </div>
                </article>
              </Reveal>

              {/* Shelter & Emergency Split Cards */}
              <Reveal delayMs={160} className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="glass-card glass-card-interactive rounded-2xl p-7 h-[280px] flex flex-col justify-between bg-gradient-to-br from-[#10243D] to-[#081426]">
                  <div className="w-11 h-11 rounded-xl bg-white/8 border border-white/12 flex items-center justify-center text-[#42D9E8]">
                    <Home className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs font-medium text-slate-400">Safe Housing</span>
                    <h3 className="mt-1 text-xl font-bold text-[#F8FAFC]">Shelter & Repair</h3>
                    <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                      Temporary accommodation referrals and weatherproof repair kits.
                    </p>
                  </div>
                </div>

                <div className="relative overflow-hidden rounded-2xl p-7 h-[280px] flex flex-col justify-between bg-gradient-to-br from-[#0E9486] via-[#10243D] to-[#081426] border border-[#12B8A6]/35">
                  <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/20 flex items-center justify-center text-[#F8FAFC]">
                    <Siren className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-xs font-medium text-[#A5F3FC]">Rapid Response</span>
                    <h3 className="mt-1 text-xl font-bold text-[#F8FAFC]">Emergency Relief</h3>
                    <p className="mt-2 text-sm text-slate-200 leading-relaxed">
                      Priority dispatch for clean water, monsoon, and heatwave kits.
                    </p>
                  </div>
                </div>
              </Reveal>
            </div>

            {/* Clean 4-item Platform Pillars Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-4">
              {PLATFORM_PILLARS.map(({ icon: Icon, title, description }) => (
                <div key={title} className="glass-card rounded-xl p-5 flex items-start gap-3.5">
                  <Icon className="w-5 h-5 text-[#42D9E8] shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#F8FAFC]">{title}</h3>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">{description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. COMMUNITY IMPACT PHOTOGRAPHIC SECTION */}
        <section id="impact" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 py-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <Reveal className="lg:col-span-7">
              <div className="relative h-[360px] lg:h-full min-h-[380px] rounded-2xl overflow-hidden border border-white/10 group">
                <SafeImage
                  src={LANDING_MEDIA.communityTeam}
                  alt="Community welfare team preparing ration kits across Karachi"
                  className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                  fallbackIcon={<HeartHandshake className="w-10 h-10" />}
                  fallbackLabel="Karachi Field Network"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#081426]/92 via-[#081426]/30 to-transparent" />
                <div className="absolute bottom-6 inset-x-6 glass-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[#42D9E8]">Citywide Coverage</p>
                    <p className="text-base font-semibold text-[#F8FAFC]">
                      Serving eight Karachi districts with dignified care
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-slate-300">
                    <MapPin className="w-4 h-4 text-[#12B8A6]" />
                    <span>Karachi, Pakistan</span>
                  </div>
                </div>
              </div>
            </Reveal>

            <Reveal delayMs={100} className="lg:col-span-5 flex flex-col justify-between gap-6">
              <div>
                <p className="text-sm font-medium text-[#42D9E8] mb-2">Community Impact</p>
                <h2 className="text-3xl font-bold tracking-tight text-[#F8FAFC]" style={{ textWrap: 'balance' }}>
                  Built around local neighborhoods and human dignity.
                </h2>
                <p className="mt-3 text-sm text-slate-400 leading-relaxed">
                  Private household identities remain protected with masked labels while organizations
                  coordinate real supply availability where demand peaks.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {DISTRICT_HIGHLIGHTS.map((d) => (
                  <div key={d.name} className="glass-card rounded-xl p-4">
                    <p className="text-sm font-semibold text-[#F8FAFC]">{d.name}</p>
                    <p className="mt-0.5 text-xs text-[#2DD4BF]">{d.focus}</p>
                  </div>
                ))}
              </div>

              <div className="relative h-32 rounded-xl overflow-hidden border border-white/10">
                <SafeImage
                  src={LANDING_MEDIA.medicine}
                  alt="Community clinic health workers consulting patients"
                  className="w-full h-full object-cover opacity-80"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#081426]/90 to-[#081426]/40 flex items-center px-5">
                  <p className="text-xs sm:text-sm font-medium text-[#F8FAFC] max-w-xs">
                    Every sensitive approval stays strictly with verified human caseworkers.
                  </p>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* 6. ROLE-BASED FEATURE PRESENTATION */}
        <section id="roles" className="scroll-mt-20 relative overflow-hidden border-y border-white/[0.08] py-24">
          <div className="absolute inset-0">
            <SafeImage
              src={LANDING_MEDIA.network}
              alt="Karachi coastal skyline illuminated at dusk"
              className="w-full h-full object-cover opacity-30"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#081426]/95 via-[#0B1B30]/88 to-[#081426]/96" />
          </div>

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6">
            <Reveal>
              <div className="max-w-2xl mb-12">
                <p className="text-sm font-medium text-[#42D9E8] mb-2">Role-Based Portals</p>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#F8FAFC]" style={{ textWrap: 'balance' }}>
                  Four tailored workspaces. One connected network.
                </h2>
              </div>
            </Reveal>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {ROLE_PORTALS.map(({ role, title, tagline, cta, icon: Icon }, idx) => (
                <Reveal key={role} delayMs={idx * 70}>
                  <button
                    type="button"
                    onClick={() =>
                      role === 'admin' ? onOpenAuth('login') : onOpenAuth('register', role)
                    }
                    className="w-full h-full text-left glass-card glass-card-interactive rounded-2xl p-6 flex flex-col justify-between cursor-pointer group"
                  >
                    <div>
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#12B8A6]/20 to-[#42D9E8]/10 border border-white/12 flex items-center justify-center text-[#42D9E8] mb-5">
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="text-lg font-semibold text-[#F8FAFC]">{title}</h3>
                      <p className="mt-2 text-sm text-slate-400 leading-relaxed">{tagline}</p>
                    </div>
                    <span className="mt-6 inline-flex items-center gap-1.5 text-xs font-semibold text-[#42D9E8] group-hover:translate-x-0.5 transition-transform">
                      {cta} <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* 7. ABOUT / CONVERSION BAND */}
        <section id="about" className="scroll-mt-20 max-w-7xl mx-auto px-4 sm:px-6 py-24">
          <Reveal>
            <div className="gradient-border-teal rounded-3xl p-8 sm:p-12 lg:p-14 flex flex-col lg:flex-row lg:items-center justify-between gap-10">
              <div className="max-w-xl">
                <p className="text-sm font-medium text-[#42D9E8] mb-2">About Khidmat AI</p>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-[#F8FAFC]" style={{ textWrap: 'balance' }}>
                  Human compassion, backed by reliable infrastructure.
                </h2>
                <p className="mt-3 text-sm sm:text-base text-slate-300 leading-relaxed">
                  Uniting residents, verified NGOs, and volunteers on one private, real-time cloud
                  platform built for Karachi.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'beneficiary')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 text-sm font-semibold text-[#081426] bg-gradient-to-r from-[#12B8A6] to-[#42D9E8] rounded-xl hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                >
                  Get Assistance <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('register', 'volunteer')}
                  className="px-6 py-3.5 text-sm font-semibold text-[#F8FAFC] border border-white/20 bg-white/[0.06] hover:bg-white/[0.12] rounded-xl transition-all cursor-pointer whitespace-nowrap"
                >
                  Join as Volunteer
                </button>
              </div>
            </div>
          </Reveal>
        </section>
      </main>

      {/* 8. Strong Modern Footer */}
      <footer className="relative z-10 border-t border-white/[0.08] bg-[#06101E] py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-8">
          <div className="space-y-2.5">
            <BrandLogo variant="light" size="sm" showTagline />
            <p className="text-xs text-slate-400">
              Serving Korangi · Lyari · Orangi · Malir · Gulshan · Saddar · Central · Keamari
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400">
            {navLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => scrollToSection(link.id)}
                className="hover:text-[#42D9E8] transition-colors cursor-pointer"
              >
                {link.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="font-semibold text-[#F8FAFC] hover:text-[#42D9E8] cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="font-semibold text-[#42D9E8] hover:text-[#F8FAFC] cursor-pointer"
            >
              Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
