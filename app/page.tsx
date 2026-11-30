import { SiteHeader } from "@/components/landing/site-header";
import { Hero } from "@/components/landing/hero";
import { BeverageAmbience } from "@/components/landing/beverage-ambience";
import { HomeEffects } from "@/components/landing/home-effects";
import { ContactBand, DiningFaq, DiningFooter, DishGrid, FirstBite, HowItFeels, HowSteps } from "@/components/landing/dining-sections";

export default function LandingPage() {
  return (
    <div data-dining-root className="relative min-h-screen overflow-hidden bg-[#10090d] text-[#FAF5EE]">
      <HomeEffects />
      <BeverageAmbience />
      <div className="shape pointer-events-none fixed top-36 -left-16 size-64 rounded-full border border-[#FF006E]/25" />
      <div className="shape pointer-events-none fixed top-[46%] -right-8 size-36 rotate-12 border border-[#00D4FF]/30" />
      <main id="main" className="relative z-10 mx-auto max-w-6xl px-5 sm:px-8">
        <SiteHeader />
        <Hero />
        <DishGrid />
        <FirstBite />
        <HowSteps />
        <HowItFeels />
        <DiningFaq />
        <ContactBand />
        <DiningFooter />
      </main>
    </div>
  );
}
