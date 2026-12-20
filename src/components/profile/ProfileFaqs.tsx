import type { Trainer } from "@/types";
import { publicSpecialistFaqs } from "@/lib/specialist-faqs";
import { ProfileSection } from "./ProfileSection";
import { ProfileSectionHeader } from "./ProfileSectionHeader";

export function ProfileFaqs({ trainer }: { trainer: Trainer }) {
  const faqs = publicSpecialistFaqs(trainer.faqAnswers);

  return (
    <ProfileSection variant="panel" aria-label="FAQs">
      <ProfileSectionHeader title="FAQs" />
      {faqs.length === 0 ? (
        <p className="profile-faqs__empty">No FAQs yet.</p>
      ) : (
        <div className="profile-faqs">
          {faqs.map((item) => (
            <details key={item.id} className="profile-faq">
              <summary>{item.question}</summary>
              <p>{item.answer}</p>
            </details>
          ))}
        </div>
      )}
    </ProfileSection>
  );
}
