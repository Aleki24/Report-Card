import { Section, SectionHeader } from './ui/Section';
import { ContactPanel } from './ContactPanel';

/** Reach the owner from the landing page itself: email, call, WhatsApp or the form. */
export default function ContactSection() {
  return (
    <Section id="contact">
      <SectionHeader eyebrow="Contact" title="Talk to the" highlight="Skulbase team." />
      <ContactPanel />
    </Section>
  );
}
