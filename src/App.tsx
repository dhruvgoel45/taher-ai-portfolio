import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Check, Download, Menu, RotateCcw, Sparkles, X } from "lucide-react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Hls from "hls.js";

gsap.registerPlugin(ScrollTrigger);

const VIDEO_SRC = "https://stream.mux.com/Aa02T7oM1wH5Mk5EEVDYhbZ1ChcdhRsS2m1NYyx4Ua1g.m3u8";
const CV_URL = "/Dhruv_Goel_CV.pdf";

const projects = [
  {
    title: "SQL-Aware AI HR Chatbot & NL-to-SQL Agent",
    type: "Enterprise HR Automation",
    description: "Enterprise HR chatbot powered by a Natural Language to SQL agent (OpenAI, LangChain, FastAPI, React, Redis, MongoDB), allowing employees to query enterprise data conversationally; features include task management, automated query handling, policy access, and an intelligent QA system.",
    tags: ["OpenAI", "LangChain", "FastAPI", "React", "Redis", "MongoDB", "NL-to-SQL"],
    image: "/assets/project-rag-chatbot.png",
  },
  {
    title: "AI-Driven Professional Relationship Graph Engine",
    type: "Graph AI & Knowledge Modeling",
    description: "Core relationship intelligence engine at Scuba.ai that maps and visualizes professional connection networks by ingesting multi-platform connection data from LinkedIn, Google Workspace, and Microsoft Graph (email, calendar, and events).",
    tags: ["Neo4j", "PostgreSQL", "LangGraph", "FastAPI", "React", "OpenAI", "Redis"],
    image: "/assets/project-autosphere.png",
  },
  {
    title: "Multilingual Enterprise RAG & Voice AI Solutions",
    type: "Enterprise Conversational AI",
    description: "Secure, data-aware multilingual RAG chatbot workflows and voice-based AI solutions built for enterprise use cases at KPMG to significantly enhance accessibility and conversational intelligence for end users.",
    tags: ["Python", "LangChain", "FastAPI", "React", "OpenAI", "Redis", "MongoDB", "Voice AI"],
    image: "/assets/project-desktop-assistant.png",
  },
  {
    title: "Autonomous Tech Stack Intelligence Agent",
    type: "Agentic AI Workflow",
    description: "Autonomous agentic workflow tool designed to analyze and extract company technology stacks using intelligent web extraction, with structured multi-turn conversation and query history persisted in PostgreSQL.",
    tags: ["LangChain", "FastAPI", "PostgreSQL", "Firecrawl", "Streamlit", "Agentic AI"],
    image: "/assets/project-gemini-subagents.png",
  },
  {
    title: "High-Throughput Lead Generation & Scraping Pipeline",
    type: "AI Lead Intelligence",
    description: "End-to-end automated prospect identification engine engineered with LangChain, web scraping pipelines, and SQL-based processes for high-speed extraction, paired with an interactive Streamlit exploration frontend.",
    tags: ["Python", "LangChain", "Firecrawl", "SQL Pipelines", "Streamlit", "Data Scraping"],
    image: "/assets/project-ai-smartchoice.png",
  },
  {
    title: "Scuba.ai Platform & Business Operations Agent",
    type: "Full-Stack AI Platform",
    description: "Full-stack application and agentic AI workflows integrating autonomous AI into everyday business operations, accompanied by PostgreSQL and Neo4j data modeling for a successful commercial product launch.",
    tags: ["React", "FastAPI", "LangGraph", "Docker", "Neo4j", "PostgreSQL", "OpenAI"],
    image: "/assets/project-arabic-ocr.png",
  },
];

const skillGroups = [
  {
    title: "AI & GenAI Frameworks",
    skills: ["LangChain", "LangGraph", "FastAPI", "Streamlit", "OpenAI APIs", "RAG Pipelines", "Agentic AI Workflows", "Natural Language to SQL", "Multilingual Voice AI", "Firecrawl"],
  },
  {
    title: "Languages & Full Stack",
    skills: ["Python", "JavaScript", "SQL", "React.js", "Node.js", "MERN Stack", "REST APIs", "Tailwind CSS", "HTML5", "Modern ES6+"],
  },
  {
    title: "Data, Graphs & Cloud",
    skills: ["PostgreSQL", "Neo4j", "MongoDB", "Redis", "Docker", "Knowledge Graphs", "SQL Data Pipelines", "Graph Modeling", "Cloud Computing"],
  },
  {
    title: "Data & Enterprise Integrations",
    skills: ["Web Scraping", "LinkedIn API", "Google Workspace APIs", "Microsoft Graph API", "Email & Calendar Sync", "Structured Extraction"],
  },
  {
    title: "Core Concepts & Architecture",
    skills: ["Generative AI", "LLM Applications", "Conversational AI", "AI Agents", "HR Automation", "Relationship Graph Modelling", "Machine Learning", "Deep Learning", "System Design"],
  },
  {
    title: "Leadership & Delivery",
    skills: ["President of Tech Society", "Technical Screening & Hiring", "Digital Transformation", "Product Launch", "Agile Engineering", "End-to-End AI Solutions"],
  },
];

const experience = [
  {
    role: "Analyst (AI Engineer)",
    company: "KPMG",
    location: "India",
    date: "Sept 2025 — Present (1.3 years)",
    points: [
      "Built multilingual RAG-based chatbot workflows using Python and LangChain to support secure, data-aware conversational AI for enterprise operations.",
      "Developed voice-based AI solutions supporting multiple languages to improve accessibility for diverse end users.",
      "Contributed to a full website revamp in React alongside the core engineering team as part of a large-scale digital transformation project.",
      "Conducted technical profile screening and evaluated candidate qualifications to support strategic hiring for the AI engineering unit.",
    ],
  },
  {
    role: "Platform Engineer",
    company: "Scuba.ai",
    location: "India",
    date: "March 2025 — July 2025 (5 months)",
    points: [
      "Built agentic AI workflows as part of the core engineering team to integrate autonomous AI capabilities into everyday business operations.",
      "Contributed to the core product's AI-driven relationship graph engine, mapping and visualizing professional connections by ingesting multi-platform data from LinkedIn, Google, and Microsoft integrations (email, calendar, and events).",
      "Used advanced web scraping techniques to construct high-quality structured datasets for downstream AI applications.",
      "Developed a full-stack application using React, FastAPI, LangGraph, and OpenAI to support business operations.",
      "Supported a product launch and led a full website revamp, working with PostgreSQL and Neo4j for data modeling and storage.",
    ],
  },
  {
    role: "GenAI Machine Learning Engineer",
    company: "Nebula9.ai",
    location: "India",
    date: "Oct 2024 — Feb 2025 (5 months)",
    points: [
      "Developed an SQL-aware AI HR Chatbot using a Natural Language to SQL agent (OpenAI, LangChain, FastAPI, React, Redis, MongoDB), enabling employees to query enterprise data conversationally.",
      "Engineered AI-driven lead-generation automation pipelines using LangChain and Firecrawl for efficient prospect identification.",
      "Designed an agentic workflow tool to analyze company tech stacks, with conversation history persistently stored in PostgreSQL.",
      "Built an interactive Streamlit-based frontend for exploratory analysis of scraped and processed datasets.",
      "Implemented a conversational chat interface allowing employees to seamlessly interact with internal HR workflows, policy queries, and task management.",
    ],
  },
];

const educationData = [
  {
    institution: "BML Munjal University",
    degree: "Bachelor of Technology in Computer Science, Minor in Entrepreneurship",
    date: "Graduated July 2025 · CGPA: 7.53",
    details: "Relevant Coursework: Cloud Computing, Operating Systems, Database Management Systems, Machine Learning, Human Computer Interaction.",
  },
  {
    institution: "Modern School, Barakhamba Road",
    degree: "Higher Secondary School Certificate (Class XII)",
    date: "Completed April 2021 · Percentage: 91%",
    details: "Strong foundation in Mathematics, Computer Science, and Physics.",
  },
];

const leadershipPoints = [
  "Served as President of college technical society, leading technical workshops, national hackathons, and developer bootcamps.",
  "Delivered end-to-end production AI solutions across enterprise, hospitality, and lead-generation domains at KPMG, Scuba.ai, and Nebula9.ai.",
  "Led technical profile screening and evaluated candidate qualifications to support strategic hiring for KPMG's AI engineering team.",
  "Bilingual proficiency: English (Professional working proficiency) and Hindi (Native).",
];

const explorations = [
  { src: "/assets/ai-agent.svg", title: "Agentic AI Workflows" },
  { src: "/assets/rag-system.svg", title: "Enterprise RAG & Voice" },
  { src: "/assets/computer-vision.svg", title: "Natural Language to SQL" },
  { src: "/assets/document-ocr.svg", title: "Relationship Graph Engines" },
  { src: "/assets/mlops-cloud.svg", title: "Cloud & Data Stack" },
  { src: "/assets/automation-erp.svg", title: "Lead Intelligence Automation" },
];

function VideoBackground({ flipped = false }: { flipped?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let hls: Hls | undefined;
    if (Hls.isSupported()) {
      hls = new Hls({ enableWorker: true });
      hls.loadSource(VIDEO_SRC);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => video.play().catch(() => undefined));
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = VIDEO_SRC;
    }
    return () => hls?.destroy();
  }, []);
  return <video ref={ref} muted loop autoPlay playsInline className={`absolute inset-0 h-full w-full object-cover ${flipped ? "scale-y-[-1]" : ""}`} />;
}

function LoadingScreen({ onComplete }: { onComplete: () => void }) {
  const [count, setCount] = useState(0);
  const words = ["Architect", "Orchestrate", "Deploy"];
  useEffect(() => {
    const start = performance.now();
    let id = 0;
    const tick = (now: number) => {
      const value = Math.min(100, Math.floor(((now - start) / 2700) * 100));
      setCount(value);
      if (value < 100) id = requestAnimationFrame(tick);
      else setTimeout(onComplete, 400);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [onComplete]);
  return (
    <motion.div exit={{ opacity: 0, transition: { duration: .65 } }} className="fixed inset-0 z-[9999] bg-bg">
      <motion.p initial={{ opacity: 0, y: -20 }} animate={{ opacity: 1, y: 0 }} className="absolute left-6 top-6 text-[10px] uppercase tracking-[.35em] text-muted md:left-10 md:top-10">Dhruv Goel / Portfolio</motion.p>
      <div className="absolute inset-0 grid place-items-center overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.span key={Math.min(2, Math.floor(count / 34))} initial={{ opacity: 0, y: 20 }} animate={{ opacity: .8, y: 0 }} exit={{ opacity: 0, y: -20 }} className="font-display text-5xl italic md:text-7xl lg:text-8xl">
            {words[Math.min(2, Math.floor(count / 34))]}
          </motion.span>
        </AnimatePresence>
      </div>
      <span className="absolute bottom-8 right-6 font-display text-7xl tabular-nums md:bottom-10 md:right-10 md:text-9xl">{String(count).padStart(3, "0")}</span>
      <div className="absolute bottom-0 h-[3px] w-full bg-stroke/50"><div className="accent-gradient h-full origin-left" style={{ transform: `scaleX(${count / 100})`, boxShadow: "0 0 8px rgba(137,170,204,.4)" }} /></div>
    </motion.div>
  );
}

function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState("home");
  const [menuOpen, setMenuOpen] = useState(false);
  const links = [
    { label: "Home", id: "home" },
    { label: "About", id: "about" },
    { label: "Skills", id: "skills" },
    { label: "Work", id: "work" },
    { label: "Experience", id: "experience" },
    { label: "Contact", id: "contact" },
  ];
  useEffect(() => {
    const update = () => {
      setScrolled(window.scrollY > 100);
      const current = links
        .map((link) => document.getElementById(link.id))
        .filter(Boolean)
        .reduce<HTMLElement | null>((match, section) => section!.getBoundingClientRect().top <= 140 ? section : match, null);
      if (current?.id) setActive(current.id);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const go = (id: string) => {
    setMenuOpen(false);
    document.querySelector(id)?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <nav className="fixed inset-x-0 top-0 z-50 px-3 pt-3 md:pt-6">
      <div className={`mx-auto hidden w-fit items-center gap-1 rounded-full border border-white/10 bg-surface/80 p-2 backdrop-blur-xl transition-shadow md:flex ${scrolled ? "shadow-xl shadow-black/40" : ""}`}>
        <button onClick={() => go("#home")} aria-label="Home" className="group grid h-9 w-9 place-items-center rounded-full accent-gradient">
          <span className="grid h-[34px] w-[34px] place-items-center rounded-full bg-bg font-display text-sm italic transition-transform group-hover:scale-90">DG</span>
        </button>
        <span className="mx-1 h-5 w-px bg-stroke" />
        {links.map((link) => <button key={link.id} onClick={() => go(`#${link.id}`)} className={`rounded-full px-3 py-2 text-xs transition lg:px-4 ${active === link.id ? "bg-stroke/70 text-text-primary" : "text-muted hover:bg-stroke/60 hover:text-text-primary"}`}>{link.label}</button>)}
        <span className="mx-1 h-5 w-px bg-stroke" />
        <a href="https://wa.me/917838531201" target="_blank" rel="noreferrer" className="gradient-border rounded-full bg-surface px-3 py-2 text-xs sm:px-4">WhatsApp <ArrowUpRight className="ml-1 inline h-3 w-3" /></a>
      </div>
      <div className={`relative mx-auto flex max-w-md items-center justify-between rounded-full border border-white/10 bg-surface/85 p-2 pl-2.5 backdrop-blur-xl transition-shadow md:hidden ${scrolled ? "shadow-xl shadow-black/40" : ""}`}>
        <button onClick={() => go("#home")} aria-label="Home" className="group grid h-10 w-10 place-items-center rounded-full accent-gradient">
          <span className="grid h-[38px] w-[38px] place-items-center rounded-full bg-bg font-display text-sm italic transition-transform group-active:scale-90">DG</span>
        </button>
        <button onClick={() => go(`#${active}`)} className="rounded-full px-3 py-2 text-[10px] uppercase tracking-[.2em] text-muted">{links.find((link) => link.id === active)?.label}</button>
        <div className="flex items-center gap-1.5">
          <a aria-label="Chat on WhatsApp" href="https://wa.me/917838531201" target="_blank" rel="noreferrer" className="grid h-10 w-10 place-items-center rounded-full border border-stroke bg-bg text-text-primary"><ArrowUpRight className="h-4 w-4" /></a>
          <button onClick={() => setMenuOpen((open) => !open)} aria-label={menuOpen ? "Close menu" : "Open menu"} aria-expanded={menuOpen} className="grid h-10 w-10 place-items-center rounded-full border border-stroke bg-bg text-text-primary">
            <AnimatePresence mode="wait" initial={false}>{menuOpen ? <motion.span key="close" initial={{ opacity: 0, rotate: -90 }} animate={{ opacity: 1, rotate: 0 }} exit={{ opacity: 0, rotate: 90 }}><X className="h-4 w-4" /></motion.span> : <motion.span key="menu" initial={{ opacity: 0, rotate: 90 }} animate={{ opacity: 1, rotate: 0 }} exit={{ opacity: 0, rotate: -90 }}><Menu className="h-4 w-4" /></motion.span>}</AnimatePresence>
          </button>
        </div>
      </div>
      <AnimatePresence>
        {menuOpen && (
          <motion.div initial={{ opacity: 0, y: -15, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -12, scale: .97 }} transition={{ duration: .25 }} className="mx-auto mt-2 max-w-md overflow-hidden rounded-[28px] border border-white/10 bg-surface/95 p-3 shadow-2xl shadow-black/60 backdrop-blur-2xl md:hidden">
            <div className="grid grid-cols-2 gap-2">
              {links.map((link, i) => <motion.button initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * .035 }} key={link.id} onClick={() => go(`#${link.id}`)} className={`flex items-center justify-between rounded-2xl border px-4 py-4 text-left text-sm transition ${active === link.id ? "border-[#89aacc]/40 bg-[#102136] text-text-primary" : "border-stroke bg-bg/60 text-muted"}`}><span>{link.label}</span><span className="font-display text-lg italic">{String(i + 1).padStart(2, "0")}</span></motion.button>)}
            </div>
            <a href="https://wa.me/917838531201" target="_blank" rel="noreferrer" className="accent-gradient mt-2 flex items-center justify-between rounded-2xl px-5 py-4 text-sm text-bg"><span>Start a WhatsApp conversation</span><ArrowUpRight className="h-4 w-4" /></a>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}

function Hero({ ready, onAsk }: { ready: boolean; onAsk: (question: string) => void }) {
  const sectionRef = useRef<HTMLElement>(null);
  const [question, setQuestion] = useState("");
  const roles = ["AI & GenAI Engineer", "Analyst (AI) @ KPMG", "Agentic Systems Builder"];
  const [role, setRole] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setRole((r) => (r + 1) % roles.length), 2000);
    return () => clearInterval(timer);
  }, []);
  useLayoutEffect(() => {
    if (!ready) return;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
      tl.fromTo(".name-reveal", { opacity: 0, y: 60 }, { opacity: 1, y: 0, duration: 1.25, delay: .1 })
        .fromTo(".blur-in", { opacity: 0, filter: "blur(10px)", y: 20 }, { opacity: 1, filter: "blur(0px)", y: 0, duration: 1, stagger: .1 }, "-=.75");
    }, sectionRef);
    return () => ctx.revert();
  }, [ready]);
  const submitQuestion = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) return;
    setQuestion("");
    onAsk(q);
  };
  return (
    <section id="home" ref={sectionRef} className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-24 text-center sm:px-6 md:py-28">
      <VideoBackground />
      <div className="absolute inset-0 bg-black/35" />
      <div className="absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-bg via-bg/40 to-transparent" />
      <div className="noise pointer-events-none absolute inset-0" />
      <div className="relative z-10 flex w-full flex-col items-center pt-10 md:pt-16">
        <p className="blur-in mb-6 text-[10px] uppercase tracking-[.4em] text-white/55 md:mb-8">AI &amp; GenAI Engineering · India</p>
        <h1 className="name-reveal mb-5 font-display text-6xl italic leading-[.84] tracking-[-.04em] md:mb-6 md:text-8xl lg:text-[8rem]">Dhruv Goel<span className="sr-only"> — AI &amp; GenAI Engineer at KPMG</span></h1>
        <p className="blur-in mb-4 text-sm text-white/70 md:text-base">Analyst (AI Engineer) at <span className="inline-block font-display text-xl italic text-white md:text-2xl">KPMG</span></p>
        <p className="blur-in mb-5 max-w-xs text-[10px] uppercase leading-5 tracking-[.25em] sm:max-w-none md:mb-6">
          {roles.map((r, i) => (
            <span key={r} className={`transition-colors duration-700 ${i === role ? "text-white" : "text-white/35"}`}>{i > 0 ? " · " : ""}{r}</span>
          ))}
        </p>
        <p className="blur-in mb-7 max-w-xl text-sm leading-7 text-white/55 md:mb-9 md:text-base">I architect and ship full-stack AI products across multilingual RAG pipelines, Natural Language to SQL agents, relationship knowledge graphs, and agentic workflows.</p>

        <div className="blur-in w-full max-w-3xl">
          <form
            onSubmit={submitQuestion}
            className="group relative flex items-center gap-2 rounded-2xl border border-white/15 bg-black/45 p-2 pl-4 text-left shadow-2xl shadow-black/50 backdrop-blur-xl transition duration-300 focus-within:border-[#89aacc]/70 focus-within:bg-black/60 focus-within:shadow-[0_0_0_1px_rgba(137,170,204,.25),0_24px_60px_rgba(0,0,0,.55)] sm:rounded-full sm:pl-5"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[#a0cfff] transition group-focus-within:scale-110" aria-hidden="true" />
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              aria-label="Ask Dhruv's Portfolio Assistant a question"
              placeholder="Ask Dhruv's Portfolio Assistant anything — experience, projects, skills…"
              className="min-w-0 flex-1 bg-transparent py-3 text-sm text-white outline-none placeholder:text-white/40"
            />
            <button
              type="submit"
              disabled={!question.trim()}
              className="accent-gradient inline-flex shrink-0 items-center justify-center gap-2 rounded-full px-4 py-3 text-xs font-medium text-bg transition duration-300 hover:scale-[1.04] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100 sm:px-5"
            >
              <span className="hidden sm:inline">Ask AI</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
          <p className="mt-3 px-1 text-xs leading-5 text-white/50">
            Chat with <span className="text-white/80">Dhruv's Portfolio Assistant</span> — it answers questions about Dhruv's experience, projects, and skills on his behalf.
          </p>
        </div>

        <div className="blur-in mt-7 flex w-full max-w-sm flex-col gap-3 sm:w-auto sm:max-w-none sm:flex-row sm:items-center md:mt-8">
          <a href="#work" className="gradient-border inline-flex items-center justify-center rounded-full bg-text-primary px-6 py-3.5 text-sm text-bg transition duration-300 hover:scale-105 hover:bg-bg hover:text-text-primary md:px-7">See projects <ArrowDownRight className="ml-2 h-4 w-4" /></a>
          <a href={CV_URL} download="Dhruv_Goel_CV.pdf" className="gradient-border inline-flex items-center justify-center rounded-full bg-bg/80 px-6 py-3.5 text-sm ring-1 ring-stroke transition duration-300 hover:scale-105 md:px-7">Download CV <Download className="ml-2 h-4 w-4" /></a>
          <a href="https://wa.me/917838531201" target="_blank" rel="noreferrer" className="gradient-border inline-flex items-center justify-center rounded-full bg-bg/80 px-6 py-3.5 text-sm ring-1 ring-stroke transition duration-300 hover:scale-105 md:px-7">WhatsApp me</a>
        </div>
      </div>
      <div className="absolute bottom-7 left-1/2 z-10 hidden -translate-x-1/2 flex-col items-center gap-3 text-[9px] uppercase tracking-[.3em] text-white/45 sm:flex">
        Scroll <span className="relative h-9 w-px overflow-hidden bg-white/20"><span className="animate-scroll-down absolute inset-x-0 top-0 h-1/2 accent-gradient" /></span>
      </div>
    </section>
  );
}

function About() {
  const sectionRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: { trigger: sectionRef.current, start: "top 82%", toggleActions: "play none none none" },
        defaults: { ease: "power3.out" },
      });
      tl.fromTo(".about-frame", { clipPath: "inset(100% 0% 0% 0%)", y: 55, rotate: -5 }, { clipPath: "inset(0% 0% 0% 0%)", y: 0, rotate: -2, duration: 1.15 })
        .fromTo(".about-copy > *", { opacity: 0, y: 24, filter: "blur(7px)" }, { opacity: 1, y: 0, filter: "blur(0px)", duration: .75, stagger: .09 }, "-=.72");
      gsap.to(".about-photo", { yPercent: -8, scale: 1.06, ease: "none", scrollTrigger: { trigger: sectionRef.current, start: "top bottom", end: "bottom top", scrub: 1 } });
      gsap.to(".about-glow", { y: -45, x: 20, rotate: 8, ease: "none", scrollTrigger: { trigger: sectionRef.current, start: "top bottom", end: "bottom top", scrub: 1.2 } });
    }, sectionRef);
    const refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 3300);
    return () => {
      window.clearTimeout(refreshTimer);
      ctx.revert();
    };
  }, []);
  return (
    <section id="about" ref={sectionRef} className="relative overflow-hidden border-b border-stroke bg-bg py-20 md:py-32">
      <div className="noise pointer-events-none absolute inset-0" />
      <div className="about-glow accent-gradient pointer-events-none absolute -right-40 top-20 h-72 w-72 rounded-full opacity-10 blur-[110px] md:h-[30rem] md:w-[30rem]" />
      <div className="relative mx-auto grid max-w-[1200px] items-center gap-12 px-6 md:grid-cols-[.85fr_1.15fr] md:px-10 lg:gap-20 lg:px-16">
        <div className="about-frame relative mx-auto w-full max-w-[420px]">
          <div className="about-glow accent-gradient absolute -inset-3 rotate-[-3deg] rounded-[36px] opacity-35 blur-xl" />
          <div className="relative overflow-hidden rounded-[32px] border border-white/15 bg-surface p-2 shadow-2xl shadow-black/50 transition duration-500 hover:rotate-2 hover:scale-[1.015]">
            <div className="relative aspect-[3/4] overflow-hidden rounded-[26px]">
              <img src="/assets/dhruv-goel.webp" srcSet="/assets/dhruv-goel.webp 864w, /dhruv-goel-portrait.jpg 864w" sizes="(min-width: 768px) 420px, 100vw" width={864} height={1149} fetchPriority="high" alt="Dhruv Goel, AI & GenAI Engineer at KPMG" className="about-photo h-[112%] w-full object-cover object-[50%_20%] transition duration-700 hover:scale-[1.08]" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
              <div className="absolute inset-x-5 bottom-5 flex items-end justify-between gap-4">
                <div><p className="font-display text-2xl italic">Dhruv Goel</p><p className="mt-1 text-[9px] uppercase tracking-[.24em] text-white/55">Analyst (AI) · KPMG</p></div>
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-black/40 backdrop-blur-md" title="Available for opportunities"><span className="h-2 w-2 rounded-full bg-emerald-400" /></span>
              </div>
            </div>
          </div>
        </div>
        <div className="about-copy">
          <div className="mb-5 flex items-center gap-3"><span className="h-px w-8 bg-stroke" /><span className="text-[10px] uppercase tracking-[.35em] text-muted">About me</span></div>
          <h2 className="mb-7 text-5xl font-light tracking-[-.05em] md:text-7xl">Engineering AI that <span className="font-display italic">ships.</span></h2>
          <p className="mb-5 text-sm leading-7 text-muted md:text-base">A results-driven AI/GenAI Engineer currently serving as Analyst (AI Engineer) at KPMG, with over 2 years of hands-on professional experience delivering end-to-end AI solutions across enterprise, hospitality, and lead-generation domains.</p>
          <p className="mb-8 text-sm leading-7 text-muted md:text-base">Demonstrated expertise in building multilingual RAG-based chatbots, SQL-aware HR automation systems with Natural Language to SQL agents, AI-driven relationship graph engines ingesting multi-platform data (LinkedIn, Google, Microsoft), and agentic workflow tools for tech stack intelligence.</p>
          <div className="mb-8 grid grid-cols-2 gap-3">
            {[["Based in", "India"], ["Experience", "2+ Years"], ["Languages", "English · Hindi"], ["Current Role", "Analyst (AI) @ KPMG"]].map(([label, value]) => <motion.div key={label} whileHover={{ y: -5, borderColor: "rgba(137,170,204,.65)" }} transition={{ duration: .25 }} className="rounded-2xl border border-stroke bg-surface/50 p-4"><p className="mb-2 text-[9px] uppercase tracking-[.2em] text-muted">{label}</p><p className="text-sm">{value}</p></motion.div>)}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <motion.a whileHover={{ scale: 1.05 }} whileTap={{ scale: .97 }} href="https://wa.me/917838531201" target="_blank" rel="noreferrer" className="gradient-border inline-flex justify-center rounded-full bg-text-primary px-7 py-3.5 text-sm text-bg">Chat on WhatsApp <ArrowUpRight className="ml-3 h-4 w-4" /></motion.a>
            <motion.a whileHover={{ scale: 1.05 }} whileTap={{ scale: .97 }} href="mailto:dhruvgoel9953@gmail.com" className="gradient-border inline-flex justify-center rounded-full bg-bg px-7 py-3.5 text-sm ring-1 ring-stroke">Email me <ArrowUpRight className="ml-3 h-4 w-4" /></motion.a>
          </div>
        </div>
      </div>
    </section>
  );
}

function SectionHeader({ eyebrow, first, italic, description, action }: { eyebrow: string; first: string; italic: string; description: string; action: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 30 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-100px" }} transition={{ duration: .9 }} className="mb-10 flex items-end justify-between md:mb-14">
      <div>
        <div className="mb-5 flex items-center gap-3"><span className="h-px w-8 bg-stroke" /><span className="text-[10px] uppercase tracking-[.35em] text-muted">{eyebrow}</span></div>
        <h2 className="mb-4 text-4xl font-light tracking-[-.04em] md:text-6xl">{first} <span className="font-display italic">{italic}</span></h2>
        <p className="max-w-md text-sm leading-6 text-muted">{description}</p>
      </div>
      <button className="gradient-border hidden rounded-full bg-bg px-6 py-3 text-xs ring-1 ring-stroke md:inline-flex">{action}<ArrowRight className="ml-4 h-4 w-4" /></button>
    </motion.div>
  );
}

function Skills() {
  const sectionRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.fromTo(".skill-chip", { opacity: 0, scale: .7, y: 8 }, {
        opacity: 1, scale: 1, y: 0, duration: .35, stagger: .018, ease: "back.out(1.8)",
        scrollTrigger: { trigger: sectionRef.current, start: "top 58%", toggleActions: "play none none none" },
      });
    }, sectionRef);
    return () => ctx.revert();
  }, []);
  return (
    <section id="skills" ref={sectionRef} className="relative overflow-hidden border-y border-stroke bg-[#080808] py-20 md:py-28">
      <div className="accent-gradient pointer-events-none absolute -left-48 top-1/3 h-80 w-80 rounded-full opacity-[.06] blur-[120px]" />
      <div className="mx-auto max-w-[1200px] px-6 md:px-10 lg:px-16">
        <SectionHeader eyebrow="Technical capabilities" first="Technical" italic="toolkit" description="End-to-end expertise spanning LangChain, LangGraph, FastAPI, React, graph databases, and cloud-native AI pipelines." action="40+ core skills" />
        <div className="grid gap-4 [perspective:1200px] md:grid-cols-2 lg:grid-cols-3">
          {skillGroups.map((group, i) => (
            <motion.article key={group.title} initial={{ opacity: 0, y: 70, rotateX: -18, scale: .94 }} whileInView={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }} viewport={{ once: true, margin: "-80px" }} whileHover={{ y: -9, scale: 1.015 }} transition={{ duration: .75, delay: (i % 3) * .08, ease: [0.25, 0.1, 0.25, 1] }} className="skill-card group relative overflow-hidden rounded-3xl border border-stroke bg-surface/50 p-6">
              <div className="card-shine pointer-events-none absolute inset-0 opacity-0 transition duration-500 group-hover:opacity-100" />
              <div className="accent-gradient absolute inset-x-8 top-0 h-px origin-left scale-x-0 transition duration-500 group-hover:scale-x-100" />
              <div className="mb-6 flex items-center justify-between">
                <h3 className="relative font-display text-2xl italic transition duration-300 group-hover:text-white">{group.title}</h3>
                <span className="relative font-display text-xl italic text-muted transition duration-500 group-hover:rotate-[360deg] group-hover:text-[#89aacc]">{String(i + 1).padStart(2, "0")}</span>
              </div>
              <div className="relative flex flex-wrap gap-2">
                {group.skills.map((skill) => <span key={skill} className="skill-chip rounded-full border border-stroke bg-bg px-3 py-2 text-[10px] uppercase tracking-[.12em] text-muted transition duration-300 hover:-translate-y-1 hover:border-[#6f9fce] hover:bg-[#102136] hover:text-text-primary">{skill}</span>)}
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Works() {
  const sectionRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>(".project-card").forEach((card) => {
        const image = card.querySelector(".project-image");
        if (image) gsap.fromTo(image, { yPercent: -5, scale: 1.08 }, { yPercent: 5, scale: 1.08, ease: "none", scrollTrigger: { trigger: card, start: "top bottom", end: "bottom top", scrub: 1 } });
      });
    }, sectionRef);
    return () => ctx.revert();
  }, []);
  return (
    <section id="work" ref={sectionRef} className="relative overflow-hidden bg-bg py-20 md:py-28">
      <div className="accent-gradient pointer-events-none absolute -right-48 top-1/4 h-96 w-96 rounded-full opacity-[.05] blur-[130px]" />
      <div className="mx-auto max-w-[1200px] px-6 md:px-10 lg:px-16">
        <SectionHeader eyebrow="Featured engineering work" first="Production" italic="AI systems" description="End-to-end AI applications built across enterprise consulting, HR automation, professional relationship mapping, and web intelligence." action="6 featured systems" />
        <div className="grid grid-cols-1 gap-5 [perspective:1400px] md:grid-cols-2 md:gap-6">
          {projects.map((project, i) => (
            <motion.article initial={{ opacity: 0, x: i % 2 === 0 ? -70 : 70, y: 45, rotateY: i % 2 === 0 ? 7 : -7 }} whileInView={{ opacity: 1, x: 0, y: 0, rotateY: 0 }} viewport={{ once: true, margin: "-90px" }} whileHover={{ y: -10 }} transition={{ duration: .85, delay: (i % 2) * .08, ease: [0.25, 0.1, 0.25, 1] }} key={project.title} className="project-card group relative overflow-hidden rounded-3xl border border-stroke bg-surface shadow-2xl shadow-black/0 transition-shadow duration-500 hover:shadow-black/50">
              <div className="card-shine pointer-events-none absolute inset-0 z-20 opacity-0 transition duration-500 group-hover:opacity-100" />
              <div className="accent-gradient absolute inset-x-8 top-0 z-30 h-px origin-center scale-x-0 transition duration-500 group-hover:scale-x-100" />
              <div className="relative aspect-[1.65] overflow-hidden">
                <img src={project.image} alt={`${project.title} — ${project.type} by Dhruv Goel`} loading="lazy" decoding="async" className="project-image h-[112%] w-full object-cover transition duration-700 ease-out group-hover:scale-[1.13]" />
                <div className="halftone absolute inset-0 opacity-20 mix-blend-multiply" />
                <div className="absolute inset-0 bg-gradient-to-t from-bg via-transparent to-transparent" />
                <div className="scan-line pointer-events-none absolute inset-x-0 top-0 h-px opacity-0 group-hover:opacity-100" />
                <span className="absolute left-5 top-5 rounded-full border border-white/15 bg-bg/60 px-3 py-2 text-[9px] uppercase tracking-[.2em] backdrop-blur-lg transition duration-500 group-hover:border-[#89aacc]/50 group-hover:bg-bg/80">{project.type}</span>
              </div>
              <div className="relative p-6 md:p-7">
                <div className="mb-4 flex items-start justify-between gap-4">
                  <h3 className="text-xl font-medium transition duration-300 group-hover:text-white md:text-2xl">{project.title}</h3>
                  <span className="font-display text-2xl italic text-muted transition duration-500 group-hover:-translate-y-1 group-hover:text-[#89aacc]">{String(i + 1).padStart(2, "0")}</span>
                </div>
                <p className="mb-5 text-sm leading-6 text-muted">{project.description}</p>
                <div className="flex flex-wrap gap-2">
                  {project.tags.map((tag) => <span key={tag} className="rounded-full border border-stroke px-3 py-1.5 text-[9px] uppercase tracking-[.14em] text-muted transition duration-300 group-hover:border-white/15">{tag}</span>)}
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Experience() {
  return (
    <section id="experience" className="bg-bg py-20 md:py-28">
      <div className="mx-auto max-w-[1200px] px-6 md:px-10 lg:px-16">
        <SectionHeader eyebrow="Employment record" first="Professional" italic="experience" description="Hands-on engineering across KPMG, Scuba.ai, and Nebula9.ai delivering real-world enterprise AI solutions." action="2+ Years Experience" />
        <div className="space-y-5">
          {experience.map((item) => (
            <motion.article key={item.company} initial={{ opacity: 0, y: 25 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ duration: .6 }} className="grid gap-6 rounded-3xl border border-stroke bg-surface/40 p-6 md:grid-cols-[.75fr_1.5fr] md:p-8">
              <div>
                <p className="mb-3 text-[9px] uppercase tracking-[.25em] text-muted">{item.date}</p>
                <h3 className="mb-2 text-xl font-medium">{item.role}</h3>
                <p className="font-display text-2xl italic">{item.company}</p>
                <p className="mt-2 text-xs text-muted">{item.location}</p>
              </div>
              <ul className="space-y-4">
                {item.points.map((point) => <li key={point} className="flex gap-3 text-sm leading-6 text-muted"><Check className="mt-1 h-4 w-4 shrink-0 text-[#89aacc]" />{point}</li>)}
              </ul>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

function Credentials() {
  return (
    <section className="border-y border-stroke bg-[#080808] py-20 md:py-28">
      <div className="mx-auto grid max-w-[1200px] gap-12 px-6 md:grid-cols-2 md:px-10 lg:px-16">
        <motion.div initial={{ opacity: 0, y: 25 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          <p className="mb-5 text-[10px] uppercase tracking-[.35em] text-muted">Education & academic record</p>
          <h2 className="mb-7 text-4xl font-light tracking-[-.04em] md:text-5xl">Academic <span className="font-display italic">foundation</span></h2>
          <div className="space-y-4">
            {educationData.map((edu) => (
              <div key={edu.institution} className="rounded-3xl border border-stroke bg-surface/50 p-6">
                <p className="mb-2 text-xs uppercase tracking-[.2em] text-muted">{edu.date}</p>
                <h3 className="text-xl font-medium">{edu.institution}</h3>
                <p className="mt-1 text-sm text-[#89aacc]">{edu.degree}</p>
                <p className="mt-3 text-sm leading-6 text-muted">{edu.details}</p>
              </div>
            ))}
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 25 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: .1 }}>
          <p className="mb-5 text-[10px] uppercase tracking-[.35em] text-muted">Technical leadership & impact</p>
          <h2 className="mb-7 text-4xl font-light tracking-[-.04em] md:text-5xl">Leadership & <span className="font-display italic">achievements</span></h2>
          <div className="space-y-4">
            {leadershipPoints.map((item, i) => (
              <div key={item} className="rounded-3xl border border-stroke bg-surface/50 p-6">
                <span className="mb-3 block font-display text-3xl italic text-muted">{String(i + 1).padStart(2, "0")}</span>
                <p className="text-sm leading-6 text-muted">{item}</p>
              </div>
            ))}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

function Explorations() {
  const sectionRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [lightbox, setLightbox] = useState<string | null>(null);
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      ScrollTrigger.create({ trigger: sectionRef.current, start: "top top", end: "bottom bottom", pin: contentRef.current, pinSpacing: false });
      gsap.to(".parallax-left", { y: -450, ease: "none", scrollTrigger: { trigger: sectionRef.current, start: "top bottom", end: "bottom top", scrub: 1 } });
      gsap.fromTo(".parallax-right", { y: -350 }, { y: 300, ease: "none", scrollTrigger: { trigger: sectionRef.current, start: "top bottom", end: "bottom top", scrub: 1 } });
    }, sectionRef);
    return () => ctx.revert();
  }, []);
  return (
    <section ref={sectionRef} className="relative min-h-[300vh] overflow-hidden bg-[#080808]">
      <div ref={contentRef} className="relative z-10 flex h-screen items-center justify-center px-6 text-center">
        <div className="max-w-lg">
          <div className="mb-5 text-[10px] uppercase tracking-[.4em] text-muted">Architecture & Execution</div>
          <h2 className="mb-5 text-5xl font-light tracking-[-.05em] md:text-7xl">From idea to <span className="font-display italic">production</span></h2>
          <p className="mb-8 text-sm leading-7 text-muted">LangChain, LangGraph, FastAPI, React, PostgreSQL, Neo4j, Redis, MongoDB, and agentic workflows built for scale.</p>
          <a href="https://linkedin.com/in/dhruvgoel02" target="_blank" rel="noreferrer" className="gradient-border inline-flex rounded-full bg-bg px-6 py-3 text-xs ring-1 ring-stroke">Connect on LinkedIn <ArrowUpRight className="ml-3 h-4 w-4" /></a>
        </div>
      </div>
      <div className="pointer-events-none absolute inset-0 z-20 mx-auto grid max-w-[1400px] grid-cols-2 gap-12 px-5 md:gap-40 md:px-16">
        <div className="parallax-left flex flex-col gap-[55vh] pt-[75vh] md:items-start">
          {explorations.slice(0, 3).map((image, i) => (
            <button onClick={() => setLightbox(image.src)} key={image.src} className="group pointer-events-auto relative aspect-square w-full max-w-[320px] overflow-hidden rounded-2xl border border-white/10 shadow-2xl shadow-black/60 transition hover:scale-[1.03]" style={{ transform: `rotate(${[-5, 3, -3][i]}deg)` }}>
              <img src={image.src} alt={`${image.title} — AI focus area`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <span className="absolute inset-x-4 bottom-4 rounded-full border border-white/10 bg-black/50 px-4 py-2 text-left text-[9px] uppercase tracking-[.2em] text-white/70 backdrop-blur-md transition group-hover:text-white">{image.title}</span>
            </button>
          ))}
        </div>
        <div className="parallax-right flex flex-col items-end gap-[60vh] pt-[100vh]">
          {explorations.slice(3).map((image, i) => (
            <button onClick={() => setLightbox(image.src)} key={image.src} className="group pointer-events-auto relative aspect-square w-full max-w-[320px] overflow-hidden rounded-2xl border border-white/10 shadow-2xl shadow-black/60 transition hover:scale-[1.03]" style={{ transform: `rotate(${[4, -4, 5][i]}deg)` }}>
              <img src={image.src} alt={`${image.title} — AI focus area`} loading="lazy" decoding="async" className="h-full w-full object-cover" />
              <span className="absolute inset-x-4 bottom-4 rounded-full border border-white/10 bg-black/50 px-4 py-2 text-left text-[9px] uppercase tracking-[.2em] text-white/70 backdrop-blur-md transition group-hover:text-white">{image.title}</span>
            </button>
          ))}
        </div>
      </div>
      <AnimatePresence>
        {lightbox && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setLightbox(null)} className="fixed inset-0 z-[100] grid cursor-zoom-out place-items-center bg-black/90 p-6 backdrop-blur-xl">
            <button aria-label="Close" className="absolute right-6 top-6"><X /></button>
            <motion.img initial={{ scale: .9 }} animate={{ scale: 1 }} src={lightbox} alt="" className="max-h-[82vh] max-w-[90vw] rounded-2xl object-contain" />
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

function Stats() {
  return (
    <section className="border-y border-stroke bg-bg py-16 md:py-24">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 px-6 md:grid-cols-3 md:px-10 lg:px-16">
        {[
          ["2+ Years", "Professional AI Experience"],
          ["3 Orgs", "KPMG · Scuba.ai · Nebula9.ai"],
          ["100%", "Production-Grade AI Delivery"],
        ].map(([number, label], i) => (
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * .1 }} key={label} className="border-stroke py-8 text-center md:border-r md:last:border-r-0">
            <p className="mb-2 font-display text-7xl italic md:text-8xl">{number}</p>
            <p className="text-[10px] uppercase tracking-[.3em] text-muted">{label}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

function Footer() {
  const marqueeRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tween = gsap.to(marqueeRef.current, { xPercent: -50, duration: 40, ease: "none", repeat: -1 });
    return () => { tween.kill(); };
  }, []);
  return (
    <footer id="contact" className="relative overflow-hidden bg-bg pt-20">
      <VideoBackground flipped />
      <div className="absolute inset-0 bg-black/70" />
      <div className="absolute inset-x-0 top-0 h-48 bg-gradient-to-b from-bg to-transparent" />
      <div className="noise absolute inset-0" />
      <div className="relative z-10">
        <div className="mb-20 overflow-hidden whitespace-nowrap border-y border-white/10 py-5 md:py-8"><div ref={marqueeRef} className="inline-block font-display text-5xl italic text-white/80 md:text-8xl">{"DEPLOYING INTELLIGENCE • ".repeat(12)}</div></div>
        <div className="mx-auto max-w-[1200px] px-6 text-center md:px-10 lg:px-16">
          <p className="mb-5 text-[10px] uppercase tracking-[.4em] text-white/50">Building an AI product?</p>
          <h2 className="mb-10 text-5xl font-light tracking-[-.05em] md:text-7xl">Let's ship it to <span className="font-display italic">production.</span></h2>
          <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
            <a href="https://wa.me/917838531201" target="_blank" rel="noreferrer" className="gradient-border inline-flex rounded-full bg-white px-8 py-4 text-sm text-bg transition hover:scale-105">Chat on WhatsApp <ArrowUpRight className="ml-3 h-4 w-4" /></a>
            <a href="mailto:dhruvgoel9953@gmail.com" className="gradient-border inline-flex rounded-full bg-bg/70 px-8 py-4 text-sm ring-1 ring-white/15 transition hover:scale-105">Send an email <ArrowUpRight className="ml-3 h-4 w-4" /></a>
          </div>
          <div className="mt-24 flex flex-col items-center justify-between gap-5 border-t border-white/10 py-8 text-[10px] uppercase tracking-[.2em] text-white/50 sm:flex-row">
            <div className="flex flex-wrap justify-center gap-5">
              <a href="https://linkedin.com/in/dhruvgoel02" target="_blank" rel="noreferrer" className="transition hover:text-white">LinkedIn</a>
              <a href="https://github.com/dhruvgoel45" target="_blank" rel="noreferrer" className="transition hover:text-white">GitHub</a>
              <a href="https://wa.me/917838531201" target="_blank" rel="noreferrer" className="transition hover:text-white">WhatsApp</a>
              <a href="mailto:dhruvgoel9953@gmail.com" className="transition hover:text-white">Email</a>
              <a href="tel:+917838531201" className="transition hover:text-white">+91-7838531201</a>
            </div>
            <div className="flex items-center gap-3">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              India · Open to AI &amp; GenAI opportunities
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}

// ─── Dhruv's Portfolio Assistant (AI Chat Widget) ─────────────────────────────

type Message = { role: "user" | "assistant"; text: string };

const WELCOME_MESSAGE =
  "Hi — I'm Dhruv's Portfolio Assistant. Ask me anything about Dhruv's experience, projects, or skills, and I'll answer on his behalf.";

const STARTER_QUESTIONS = [
  "What does Dhruv do at KPMG?",
  "Show me Dhruv's top projects",
  "How can I contact Dhruv?",
];

const CHAT_ERROR_MESSAGE =
  "I couldn't reach Dhruv's portfolio knowledge base just now. Please try again in a moment, or reach Dhruv directly via the Contact section.";

function normalizeHref(raw: string): string {
  const href = raw.trim();
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(href)) return href;
  if (/^[\w.-]+\.[a-z]{2,}(\/.*)?$/i.test(href)) return `https://${href}`;
  return "#";
}

// Token order matters: markdown links, inline code, bold (allowing nested italics), italics, bare URLs.
const INLINE_TOKEN_SOURCE =
  "\\[([^\\]]+)\\]\\(([^)]+)\\)|`([^`\\n]+)`|\\*\\*(?:(?:\\*[^*\\n]+\\*)|[^*\\n])+?\\*\\*|\\*(?!\\s)[^*\\n]+?\\*|https?:\\/\\/[^\\s<)]+";

function cleanPlainText(value: string): string {
  // Never leak raw markdown markers when the model forgets to close **bold** or *italic*.
  return value
    .replace(/\*{2,}/g, "")
    .replace(/(^|[^\s])\*/g, "$1")
    .replace(/\*([^\s]|$)/g, "$1");
}

function renderInlineMarkdown(text: string, depth = 0): React.ReactNode[] {
  if (depth > 4) return [text];
  const source = text.replace(/\\([*_`|])/g, "$1");
  const regex = new RegExp(INLINE_TOKEN_SOURCE, "g");
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  let match: RegExpExecArray | null;

  const pushPlain = (value: string) => {
    const cleaned = cleanPlainText(value);
    if (cleaned) nodes.push(<span key={`text-${key++}`}>{cleaned}</span>);
  };

  while ((match = regex.exec(source)) !== null) {
    const token = match[0];
    if (match.index > lastIndex) pushPlain(source.slice(lastIndex, match.index));
    lastIndex = regex.lastIndex;

    const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const [, label, rawHref] = linkMatch;
      const href = normalizeHref(rawHref);
      const isSectionLink = rawHref.trim().startsWith("/#") || rawHref.trim().startsWith("#");
      const hash = rawHref.trim().startsWith("/#") ? rawHref.trim().slice(1) : rawHref.trim();
      nodes.push(
        <a
          key={`link-${key++}`}
          href={isSectionLink ? hash : href}
          target={isSectionLink ? undefined : "_blank"}
          rel={isSectionLink ? undefined : "noreferrer noopener"}
          onClick={(e) => {
            if (isSectionLink) {
              e.preventDefault();
              document.querySelector(hash)?.scrollIntoView({ behavior: "smooth" });
            }
          }}
          className="font-medium text-[#a0cfff] underline decoration-[#89aacc]/60 underline-offset-2 transition hover:text-white"
        >
          {renderInlineMarkdown(label, depth + 1)}
        </a>
      );
      continue;
    }

    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      nodes.push(
        <code key={`code-${key++}`} className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[11.5px] text-[#cfe4fa]">
          {token.slice(1, -1)}
        </code>
      );
      continue;
    }

    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      nodes.push(
        <strong key={`bold-${key++}`} className="font-semibold text-white">
          {renderInlineMarkdown(token.slice(2, -2), depth + 1)}
        </strong>
      );
      continue;
    }

    if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      nodes.push(
        <em key={`em-${key++}`} className="italic text-white/90">
          {renderInlineMarkdown(token.slice(1, -1), depth + 1)}
        </em>
      );
      continue;
    }

    if (/^https?:\/\//.test(token)) {
      nodes.push(
        <a
          key={`url-${key++}`}
          href={token}
          target="_blank"
          rel="noreferrer noopener"
          className="break-all font-medium text-[#a0cfff] underline decoration-[#89aacc]/60 underline-offset-2 transition hover:text-white"
        >
          {token}
        </a>
      );
      continue;
    }

    pushPlain(token);
  }

  if (lastIndex < source.length) pushPlain(source.slice(lastIndex));
  return nodes;
}

type ListEntry = { indent: number; ordered: boolean; text: string };
type ColumnAlign = "left" | "center" | "right";

const LIST_ITEM_REGEX = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/;

function splitTableRow(line: string): string[] {
  let row = line.trim();
  if (row.startsWith("|")) row = row.slice(1);
  if (row.endsWith("|")) row = row.slice(0, -1);
  return row.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const row = line.trim();
  if (!row.includes("-") || !row.includes("|")) return false;
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(row);
}

function alignClass(align: ColumnAlign): string {
  if (align === "center") return "text-center";
  if (align === "right") return "text-right";
  return "text-left";
}

function renderMarkdownTable(header: string[], alignments: ColumnAlign[], rows: string[][], key: string) {
  return (
    <div key={key} className="my-2 overflow-x-auto rounded-xl border border-white/10">
      <table className="w-full border-collapse text-left text-[12.5px] leading-5">
        <thead>
          <tr className="bg-white/[.07]">
            {header.map((cell, ci) => (
              <th
                key={ci}
                scope="col"
                className={`break-words border-b border-white/10 px-3 py-2 align-top font-medium text-white/95 ${alignClass(alignments[ci] ?? "left")}`}
              >
                {renderInlineMarkdown(cell)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} className="odd:bg-white/[.02]">
              {header.map((_, ci) => (
                <td
                  key={ci}
                  className={`break-words border-t border-white/[.07] px-3 py-2 align-top text-white/80 ${alignClass(alignments[ci] ?? "left")}`}
                >
                  {renderInlineMarkdown(row[ci] ?? "")}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function renderListTree(entries: ListEntry[], keyPrefix: string): React.ReactNode {
  let index = 0;

  const renderLevel = (indent: number, ordered: boolean): React.ReactNode[] => {
    const items: React.ReactNode[] = [];
    while (index < entries.length) {
      const entry = entries[index];
      if (entry.indent !== indent || entry.ordered !== ordered) break;
      index++;
      const children: React.ReactNode[] = [];
      while (index < entries.length && entries[index].indent > indent) {
        const childIndent = entries[index].indent;
        const childOrdered = entries[index].ordered;
        const childItems = renderLevel(childIndent, childOrdered);
        if (childItems.length === 0) break;
        children.push(
          childOrdered ? (
            <ol key={`${keyPrefix}-nested-${index}`} className="my-1 list-decimal space-y-1 pl-5 marker:text-[#89aacc]">
              {childItems}
            </ol>
          ) : (
            <ul key={`${keyPrefix}-nested-${index}`} className="my-1 list-disc space-y-1 pl-4 marker:text-[#89aacc]">
              {childItems}
            </ul>
          )
        );
      }
      items.push(
        <li key={`${keyPrefix}-item-${index}`} className="pl-0.5">
          {renderInlineMarkdown(entry.text)}
          {children}
        </li>
      );
    }
    return items;
  };

  const roots: React.ReactNode[] = [];
  let count = 0;
  while (index < entries.length) {
    const start = index;
    const indent = entries[index].indent;
    const ordered = entries[index].ordered;
    const items = renderLevel(indent, ordered);
    if (index === start) {
      index++;
      continue;
    }
    roots.push(
      ordered ? (
        <ol key={`${keyPrefix}-ol-${count++}`} className="my-1 list-decimal space-y-1 pl-5 marker:text-[#89aacc]">
          {items}
        </ol>
      ) : (
        <ul key={`${keyPrefix}-ul-${count++}`} className="my-1 list-disc space-y-1 pl-4 marker:text-[#89aacc]">
          {items}
        </ul>
      )
    );
  }
  return roots.length === 1 ? roots[0] : <>{roots}</>;
}

function ChatMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let listEntries: ListEntry[] = [];
  let blockKey = 0;
  const nextKey = (prefix: string) => `${prefix}-${blockKey++}`;

  const flushList = () => {
    if (listEntries.length === 0) return;
    const entries = listEntries;
    listEntries = [];
    blocks.push(
      <div key={nextKey("list")} className="my-1.5">
        {renderListTree(entries, `list-${blockKey}`)}
      </div>
    );
  };

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();

    // Fenced code block
    if (line.startsWith("```")) {
      flushList();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      blocks.push(
        <pre key={nextKey("code")} className="my-1.5 overflow-x-auto rounded-xl border border-white/10 bg-black/50 p-3 text-[11.5px] leading-5 text-[#cfe4fa]">
          <code className="font-mono">{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    if (!line) {
      // Keep a list together when the model leaves blank lines between bullet items.
      let j = i + 1;
      while (j < lines.length && !lines[j].trim()) j++;
      if (listEntries.length > 0 && j < lines.length && LIST_ITEM_REGEX.test(lines[j])) continue;
      flushList();
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) {
      flushList();
      blocks.push(<hr key={nextKey("hr")} className="my-2.5 border-white/10" />);
      continue;
    }

    // GitHub-style markdown table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      flushList();
      const header = splitTableRow(line);
      const separator = splitTableRow(lines[i + 1]);
      const alignments: ColumnAlign[] = header.map((_, ci) => {
        const cell = separator[ci] ?? "";
        if (cell.startsWith(":") && cell.endsWith(":")) return "center";
        if (cell.endsWith(":")) return "right";
        return "left";
      });
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const rowLine = lines[i].trim();
        if (!rowLine || !rowLine.includes("|")) break;
        if (isTableSeparator(rowLine)) {
          i++;
          continue;
        }
        rows.push(splitTableRow(rowLine));
        i++;
      }
      i--;
      blocks.push(renderMarkdownTable(header, alignments, rows, nextKey("table")));
      continue;
    }

    // Headings
    const heading = line.match(/^(#{1,6})\s+(.*?)\s*#*$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      const content = renderInlineMarkdown(heading[2]);
      if (level <= 2) {
        blocks.push(<h3 key={nextKey("h")} className="mb-1 mt-2.5 text-sm font-semibold text-white first:mt-0">{content}</h3>);
      } else if (level === 3) {
        blocks.push(<h4 key={nextKey("h")} className="mb-1 mt-2.5 text-[13px] font-semibold text-white/95 first:mt-0">{content}</h4>);
      } else {
        blocks.push(<h5 key={nextKey("h")} className="mb-1 mt-2 text-[10px] font-semibold uppercase tracking-[.14em] text-white/60 first:mt-0">{content}</h5>);
      }
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      flushList();
      blocks.push(
        <blockquote key={nextKey("quote")} className="my-1.5 border-l-2 border-[#89aacc]/60 pl-3 text-white/70">
          {renderInlineMarkdown(line.slice(2))}
        </blockquote>
      );
      continue;
    }

    // Lists
    const listMatch = raw.match(LIST_ITEM_REGEX);
    if (listMatch) {
      const indent = listMatch[1].replace(/\t/g, "    ").length;
      const marker = listMatch[2];
      listEntries.push({ indent, ordered: /\d/.test(marker), text: listMatch[3] });
      continue;
    }

    // Paragraph
    flushList();
    blocks.push(
      <p key={nextKey("p")} className="my-1.5 first:mt-0 last:mb-0">
        {renderInlineMarkdown(line)}
      </p>
    );
  }

  flushList();
  return <div className="space-y-0.5">{blocks}</div>;
}

function usePortfolioChat() {
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", text: WELCOME_MESSAGE }]);
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);

  const ask = useCallback(async (raw: string) => {
    const q = raw.trim();
    if (!q || loadingRef.current) return;
    loadingRef.current = true;
    setLoading(true);
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    try {
      const res = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ question: q }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const answer =
        typeof data?.response === "string" && data.response.trim()
          ? data.response
          : "I don't have an answer for that just yet — try asking about Dhruv's experience, projects, or skills.";
      setMessages((prev) => [...prev, { role: "assistant", text: answer }]);
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", text: CHAT_ERROR_MESSAGE }]);
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    if (loadingRef.current) return;
    setMessages([{ role: "assistant", text: WELCOME_MESSAGE }]);
  }, []);

  return { messages, loading, ask, reset };
}

function ChatWidget({
  open,
  onOpenChange,
  messages,
  loading,
  onAsk,
  onReset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  messages: Message[];
  loading: boolean;
  onAsk: (question: string) => void;
  onReset: () => void;
}) {
  const [input, setInput] = useState("");
  const messagesRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const scroller = messagesRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [open, messages, loading]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 150);
    return () => window.clearTimeout(timer);
  }, [open]);

  const send = (text?: string) => {
    const q = (text ?? input).trim();
    if (!q || loading) return;
    if (text === undefined) setInput("");
    onAsk(q);
  };

  const showStarters = messages.length === 1 && !loading;

  return (
    <>
      {/* Floating launcher */}
      <motion.button
        onClick={() => onOpenChange(!open)}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.94 }}
        aria-label={open ? "Close Dhruv's Portfolio Assistant" : "Open Dhruv's Portfolio Assistant"}
        aria-expanded={open}
        className="fixed bottom-6 right-6 z-[9000] flex h-14 w-14 items-center justify-center rounded-full bg-white text-bg shadow-2xl ring-1 ring-white/20 transition md:bottom-8 md:right-8"
      >
        <AnimatePresence mode="wait" initial={false}>
          {open ? (
            <motion.span key="x" initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.18 }}>
              <X className="h-5 w-5" />
            </motion.span>
          ) : (
            <motion.span key="chat" initial={{ rotate: 90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: -90, opacity: 0 }} transition={{ duration: 0.18 }}>
              <Sparkles className="h-5 w-5" />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      {/* Chat panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            key="panel"
            role="dialog"
            aria-label="Dhruv's Portfolio Assistant"
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            className="fixed bottom-24 right-4 z-[8999] flex w-[min(92vw,410px)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[hsl(0,0%,7%)] shadow-[0_32px_80px_rgba(0,0,0,.8)] md:bottom-28 md:right-8"
            style={{ maxHeight: "min(78vh, 600px)" }}
          >
            {/* Header */}
            <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
              <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full accent-gradient text-bg">
                <span className="font-display text-sm italic leading-none">DG</span>
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[hsl(0,0%,7%)] bg-emerald-500" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium leading-none text-white">Dhruv's Portfolio Assistant</p>
                <p className="mt-1 text-[10px] uppercase tracking-[.18em] text-white/40">Answers on Dhruv's behalf</p>
              </div>
              {messages.length > 1 && (
                <button
                  onClick={onReset}
                  disabled={loading}
                  aria-label="Start a new chat"
                  title="New chat"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/10 text-white/50 transition hover:border-white/25 hover:text-white disabled:opacity-30"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Messages */}
            <div ref={messagesRef} className="chat-scroll flex flex-1 flex-col gap-3 overflow-y-auto px-4 py-4">
              {messages.map((m, i) => (
                <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`min-w-0 break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "max-w-[85%] rounded-br-md bg-white text-bg"
                        : "max-w-[92%] rounded-bl-md border border-white/10 bg-white/[.045] text-white/85"
                    }`}
                  >
                    {m.role === "assistant" ? <ChatMarkdown text={m.text} /> : m.text}
                  </div>
                </div>
              ))}

              {showStarters && (
                <div className="flex flex-wrap gap-2 pl-0.5">
                  {STARTER_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      onClick={() => send(q)}
                      className="rounded-full border border-white/10 bg-white/[.04] px-3 py-1.5 text-left text-[11px] leading-4 text-white/65 transition hover:border-[#89aacc]/50 hover:bg-[#102136] hover:text-white"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {loading && (
                <div className="flex justify-start">
                  <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-white/10 bg-white/[.045] px-4 py-3.5">
                    {[0, 1, 2].map((i) => (
                      <span
                        key={i}
                        className="h-1.5 w-1.5 rounded-full bg-white/50"
                        style={{ animation: `chat-bounce 1.2s ease-in-out ${i * 0.2}s infinite` }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Input */}
            <div className="border-t border-white/10 px-3 py-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  send();
                }}
                className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[.05] px-3 py-2 transition focus-within:border-[#89aacc]/50 focus-within:bg-white/[.07]"
              >
                <input
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask about Dhruv's work, skills, or experience…"
                  aria-label="Message Dhruv's Portfolio Assistant"
                  className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/30"
                  disabled={loading}
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  disabled={!input.trim() || loading}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-bg transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:scale-100"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>
              <p className="mt-1.5 text-center text-[9px] uppercase tracking-widest text-white/25">
                AI assistant for Dhruv Goel · answers on his behalf
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`
        @keyframes chat-bounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.5; }
          40%            { transform: translateY(-6px); opacity: 1; }
        }
        .chat-scroll { scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.16) transparent; }
        .chat-scroll::-webkit-scrollbar { width: 5px; }
        .chat-scroll::-webkit-scrollbar-thumb { background: rgba(255,255,255,.16); border-radius: 999px; }
        .chat-scroll::-webkit-scrollbar-track { background: transparent; }
      `}</style>
    </>
  );
}

export default function App() {
  const [loading, setLoading] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);
  const { messages, loading: chatLoading, ask, reset } = usePortfolioChat();

  const askFromHero = useCallback(
    (question: string) => {
      setChatOpen(true);
      void ask(question);
    },
    [ask]
  );

  return (
    <>
      <AnimatePresence>{loading && <LoadingScreen onComplete={() => setLoading(false)} />}</AnimatePresence>
      <Navbar />
      <main>
        <Hero ready={!loading} onAsk={askFromHero} />
        <About />
        <Skills />
        <Works />
        <Experience />
        <Credentials />
        <Stats />
        <Explorations />
      </main>
      <Footer />
      <ChatWidget open={chatOpen} onOpenChange={setChatOpen} messages={messages} loading={chatLoading} onAsk={ask} onReset={reset} />
    </>
  );
}
