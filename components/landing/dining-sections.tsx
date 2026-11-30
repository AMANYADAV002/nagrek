"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronDown, DoorOpen, Hourglass, Utensils } from "lucide-react";
import { faqs } from "@/lib/data/faq";

const dishes = [
  { name: "Ramen", place: "Japan", note: "Silky broth, deep comfort.", photo: "1569718212165-3a8278d5f624", border: "border-[#E5B84B]/30", rotation: "-3deg", delay: "-.4s" },
  { name: "Pad Thai", place: "Thailand", note: "Bright, tangled, unforgettable.", photo: "1559314809-0d155014e29e", border: "border-[#6ea99c]/40", rotation: "2deg", delay: "-1.1s" },
  { name: "Paella", place: "Spain", note: "A golden table centerpiece.", photo: "1534080564583-6be75777b70a", border: "border-[#c15b70]/40", rotation: "-2deg", delay: "-1.8s" },
  { name: "Croissant", place: "France", note: "Flaky mornings, shared slowly.", photo: "1555507036-ab1f4038808a", border: "border-[#efd19c]/30", rotation: "3deg", delay: "-2.5s" },
  { name: "Biryani", place: "India", note: "Perfumed, layered, generous.", photo: "1585937421612-70a008356fbe", border: "border-[#8f2948]/40", rotation: "-4deg", delay: "-3.2s" },
  { name: "Pho", place: "Vietnam", note: "Herbal warmth in every bowl.", photo: "1582878826629-29b7ad1cdc43", border: "border-[#6ea99c]/40", rotation: "2deg", delay: "-3.9s" },
  { name: "Falafel", place: "Middle East", note: "Crisp, bright, made to share.", photo: "1593001872095-7d5b3868c7a7", border: "border-[#c15b70]/40", rotation: "-2deg", delay: "-4.6s" },
  { name: "Tacos", place: "Mexico", note: "Bold flavor, no small talk.", photo: "1552332386-f8dd00dc2f85", border: "border-[#E5B84B]/30", rotation: "3deg", delay: "-5.3s" },
  { name: "Risotto", place: "Italy", note: "Creamy patience, warm company.", photo: "1476124369491-e7addf5db371", border: "border-[#6ea99c]/40", rotation: "-3deg", delay: "-6s" },
  { name: "Momo", place: "Nepal", note: "Little parcels of togetherness.", photo: "1626804475297-41608ea09aeb", border: "border-[#efd19c]/30", rotation: "2deg", delay: "-6.7s" },
];

const bites = [
  { emoji: "🍕", name: "Pizza", note: "A slice of good company.", border: "border-[#c15b70]/40" },
  { emoji: "🍣", name: "Sushi", note: "Good rolls. Great conversations.", border: "border-[#6ea99c]/40" },
  { emoji: "☕", name: "Coffee", note: "Something worth waking up for.", border: "border-[#efd19c]/40" },
  { emoji: "🍔", name: "Burger", note: "Meet between bites.", border: "border-[#8f2948]/50" },
];

function photo(id: string) {
  return `linear-gradient(180deg, rgba(17,16,24,.05), rgba(17,16,24,.9)), url('https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=700&q=80')`;
}

export function DishGrid() {
  return (
    <section id="global-dishes" className="border-t border-white/10 py-20">
      <div className="mb-8">
        <p className="text-xs tracking-[.28em] text-[#E5B84B] uppercase">A world on your plate</p>
        <h2 className="mt-3 font-heading text-4xl font-bold tracking-tight sm:text-6xl">Famous bites, shared.</h2>
        <p className="mt-3 max-w-xl text-white/60">Ten iconic dishes. Ten invitations to start a conversation.</p>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
        {dishes.map((dish) => (
          <Link
            key={dish.name}
            href="/sign-up"
            className={`food-card relative block min-h-[230px] overflow-hidden rounded-[20px] border bg-[#1A0D10]/80 p-4 ${dish.border}`}
            style={{ ["--rotation" as string]: dish.rotation, animationDelay: dish.delay, backgroundImage: photo(dish.photo) }}
          >
            <div className="relative z-10 mt-24">
              <h3 className="font-bold">{dish.name}</h3>
              <p className="text-xs text-[#E5B84B]">{dish.place}</p>
              <p className="mt-1 text-xs text-white/60">{dish.note}</p>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function FirstBite() {
  return (
    <section id="first-bite" className="scroll-mt-8 border-t border-white/10 py-24">
      <div className="mb-8">
        <p className="text-xs tracking-[.28em] text-[#FF9F1C] uppercase">01 / The first bite</p>
        <h2 className="mt-3 font-heading text-4xl font-bold tracking-tight sm:text-6xl">Find your table.</h2>
        <p className="mt-3 text-xl text-white/70">What are you craving?</p>
        <p className="mt-2 max-w-xl text-white/50">Your order is your icebreaker. Pick a craving and pull up a chair.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {bites.map((bite) => (
          <Link key={bite.name} href="/sign-up" className={`interactive glass rounded-[20px] border p-5 text-left ${bite.border}`}>
            <span className="text-5xl">{bite.emoji}</span>
            <h3 className="mt-5 text-xl font-bold">{bite.name}</h3>
            <p className="mt-2 text-white/60">{bite.note}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function HowSteps() {
  const steps = [
    { n: "01", title: "Follow your craving.", text: "Pizza night? Coffee break? Let what’s on your plate do the talking.", color: "text-[#6ea99c]", border: "border-[#6ea99c]/30" },
    { n: "02", title: "Find your kind of hungry.", text: "We match on the food, the distance, and the kind of conversation you want.", color: "text-[#c15b70]", border: "border-[#c15b70]/30" },
    { n: "03", title: "Come as you are.", text: "A short live call, then you both decide. Leave whenever the table stops feeling right.", color: "text-[#efd19c]", border: "border-[#efd19c]/30" },
  ];
  return (
    <section id="how-it-works" className="scroll-mt-8 border-t border-white/10 py-24">
      <p className="text-xs tracking-[.28em] text-[#6ea99c] uppercase">02 / No reservation needed</p>
      <h2 className="mt-3 font-heading text-4xl font-bold tracking-tight sm:text-6xl">Three little steps.</h2>
      <p className="mt-3 text-xl text-white/70">Less small talk. More big bites.</p>
      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {steps.map((step) => (
          <article key={step.n} className={`interactive glass rounded-[20px] border p-6 ${step.border}`}>
            <b className={`text-4xl ${step.color}`}>{step.n}</b>
            <h3 className="mt-8 text-xl font-bold">{step.title}</h3>
            <p className="mt-3 text-white/60">{step.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function HowItFeels() {
  const cards = [
    { icon: Hourglass, title: "Slow, not swipey.", text: "No endless deck of faces. One craving, one table, one conversation at a time.", color: "text-[#c15b70]", border: "border-[#c15b70]/30" },
    { icon: Utensils, title: "Food does the talking.", text: "A shared slice is a better icebreaker than a bio. You already have something in common.", color: "text-[#6ea99c]", border: "border-[#6ea99c]/30" },
    { icon: DoorOpen, title: "Leave whenever.", text: "Skip, accept, or close the tab. The table is yours.", color: "text-[#efd19c]", border: "border-[#efd19c]/30" },
  ];
  return (
    <section className="border-t border-white/10 py-24">
      <p className="text-xs tracking-[.28em] text-[#c15b70] uppercase">03 / How it feels</p>
      <h2 className="mt-3 font-heading text-4xl font-bold tracking-tight sm:text-6xl">Designed for company.</h2>
      <p className="mt-3 text-xl text-white/70">Less pressure. More appetite.</p>
      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {cards.map((card) => (
          <article key={card.title} className={`interactive glass rounded-[20px] border p-6 ${card.border}`}>
            <card.icon className={`size-8 ${card.color}`} aria-hidden />
            <h3 className="mt-6 text-xl font-bold">{card.title}</h3>
            <p className="mt-3 text-white/60">{card.text}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

export function DiningFaq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="scroll-mt-8 border-t border-white/10 py-24">
      <p className="text-xs tracking-[.28em] text-[#efd19c] uppercase">04 / Straight answers</p>
      <h2 className="mt-3 font-heading text-4xl font-bold tracking-tight sm:text-6xl">No fine print.</h2>
      <p className="mt-3 text-xl text-white/70">Questions, answered.</p>
      <div className="mt-10 max-w-3xl">
        {faqs.map((item, index) => {
          const isOpen = open === index;
          return (
            <div key={item.q} className={`faq-item glass mb-3 rounded-[18px] border border-white/15 ${isOpen ? "open" : ""}`}>
              <button
                type="button"
                className="faq-trigger flex w-full justify-between gap-4 p-5 text-left font-semibold"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : index)}
              >
                {item.q}
                <ChevronDown className="faq-chevron size-5 shrink-0 transition-transform" aria-hidden />
              </button>
              <div className="faq-answer">
                <div>
                  <p className="px-5 pb-5 text-white/60">{item.a}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function ContactBand() {
  return (
    <section id="contact" className="border-t border-white/10 py-24">
      <p className="text-xs tracking-[.28em] text-[#FF9F1C] uppercase">05 / Say hello</p>
      <h2 className="mt-3 font-heading text-4xl font-bold tracking-tight sm:text-6xl">We’re all ears.</h2>
      <p className="mt-3 text-xl text-white/70">Got a craving we should know about?</p>
      <p className="mt-5 max-w-xl text-white/60">
        Partnerships, press, or just a hello — reach the Nagrek team directly.
      </p>
      <div className="glass mt-8 max-w-xl rounded-[20px] border border-[#E5B84B]/35 p-6">
        <p>Nagrek · remote-first, everywhere</p>
        <p className="mt-2 text-white/60">Mon–Fri · 9:00–18:00</p>
        <a id="contact-email-link" href="mailto:founder@nagrek.com" className="mt-5 inline-flex items-center gap-2 text-[#6ea99c] transition-colors hover:text-[#efd19c]">
          founder@nagrek.com
          <ArrowUpRight className="size-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}

export function DiningFooter() {
  return (
    <footer className="border-t border-white/10 py-10">
      <div className="flex flex-col justify-between gap-6 md:flex-row">
        <div>
          <p className="font-heading text-2xl font-bold">nagrek.</p>
          <p className="mt-2 text-white/50">Never eat alone. Connect over cravings.</p>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-3 text-sm text-white/60">
          <a href="#how-it-works" className="hover:text-white">How it works</a>
          <a href="#first-bite" className="hover:text-white">Find your table</a>
          <a href="#faq" className="hover:text-white">FAQ</a>
          <Link href="/legal/privacy" className="hover:text-white">Privacy</Link>
          <Link href="/legal/terms" className="hover:text-white">Terms</Link>
          <Link href="/legal/guidelines" className="hover:text-white">Guidelines</Link>
        </nav>
      </div>
    </footer>
  );
}
