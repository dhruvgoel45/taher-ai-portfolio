# Dhruv Goel — AI & GenAI Engineer Portfolio

Interactive portfolio for Dhruv Goel, an AI/GenAI Engineer currently serving as Analyst (AI Engineer) at KPMG, with 2+ years of hands-on experience building enterprise AI, multilingual RAG, NL-to-SQL agents, and relationship knowledge graphs.

## Highlights

- Production AI & Agentic system archive (KPMG, Scuba.ai, Nebula9.ai)
- Skills, professional experience, and technical leadership
- GSAP and Framer Motion animations
- Responsive layouts and HLS video backgrounds
- Direct WhatsApp, email, and social links

## Stack

React, TypeScript, Vite, Tailwind CSS, GSAP, Framer Motion, and hls.js.

## Local Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
```

## Deploy to AWS EC2

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the step-by-step EC2 guide.

Quick summary:

```bash
# On EC2 (Ubuntu), after cloning the repo and opening port 8500 in the security group
bash deploy/setup-ec2.sh          # creates backend/.env on first run
nano backend/.env                 # add real keys
bash deploy/setup-ec2.sh          # builds frontend + starts systemd service
```
