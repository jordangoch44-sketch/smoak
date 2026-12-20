"use client";

import { InquiryAvatar } from "@/components/inquiry/InquiryAvatar";
import { CheckIcon, SendIcon } from "@/components/ui/icons";

interface InquirySentMomentProps {
  clientName: string;
  clientImage?: string;
  specialistName: string;
  specialistImage?: string;
}

/** Client and specialist photos, then the message traveling between them. */
export function InquirySentMoment({
  clientName,
  clientImage,
  specialistName,
  specialistImage,
}: InquirySentMomentProps) {
  return (
    <div className="inquiry-sent" aria-hidden>
      <div className="inquiry-sent__stage">
        <div className="inquiry-sent__track inquiry-sent__track--client">
          <div className="inquiry-sent__person inquiry-sent__person--client">
            <InquiryAvatar name={clientName} src={clientImage} size="lg" />
          </div>
        </div>
        <span className="inquiry-sent__plane">
          <SendIcon className="inquiry-sent__plane-icon" />
        </span>
        <div className="inquiry-sent__track inquiry-sent__track--specialist">
          <div className="inquiry-sent__person inquiry-sent__person--specialist">
            <div className="inquiry-sent__face">
              <InquiryAvatar name={specialistName} src={specialistImage} size="lg" />
              <span className="inquiry-sent__check">
                <CheckIcon />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
