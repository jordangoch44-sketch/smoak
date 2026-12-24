import type { Trainer } from "@/types";
import { publicSpecialistFaqs } from "@/lib/specialist-faqs";
import { ProfileSection } from "./ProfileSection";
import { ProfileSectionHeader } from "./ProfileSectionHeader";

export function ProfileFaqs({ trainer }: { trainer: Trainer }) {
  const faqs = publicSpecialistFaqs(trainer.faqAnswers);

  if (faqs.length === 0) return null;

  return (
    <ProfileSection variant="panel" aria-label="FAQs">
      <ProfileSectionHeader title="FAQs" />
      <div className="profile-faqs">
        {faqs.map((item) => (
          <details key={item.id} className="profile-faq">
            <summary>{item.question}</summary>
            <p>{item.answer}</p>
          </details>
        ))}
      </div>
    </ProfileSection>
  );
}
