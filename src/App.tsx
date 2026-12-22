import { FaqSection } from './components/FaqSection';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HowItWorks } from './components/HowItWorks';
import { SeoContent } from './components/SeoContent';
import { SupportSection } from './components/SupportSection';
import { Workbench } from './components/Workbench';

export default function App() {
  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body">
      <Header />
      <main id="top" className="flex-1">
        <Workbench />
        <HowItWorks />
        <SeoContent />
        <FaqSection />
        <SupportSection />
      </main>
      <Footer />
    </div>
  );
}
