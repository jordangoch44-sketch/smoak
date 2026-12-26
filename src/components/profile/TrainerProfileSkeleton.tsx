import type { CSSProperties } from "react";

/**
 * Layout-matched skeleton for the specialist profile (TrainerProfileView).
 * Built from the real hero/content shells — .profile-hero__stage heights,
 * .profile-hero__avatar size, the identity copy rhythm, the offer block, the
 * sheet-tab bar, and .profile-section--panel boxes are the production classes,
 * so the real profile hands off in place with no layout shift.
 */
function Bar({
  width,
  height,
  marginTop,
  borderRadius,
  flex,
}: {
  width?: string;
  height: string;
  marginTop?: string;
  borderRadius?: string;
  flex?: string;
}) {
  const style = { width, height, marginTop, borderRadius, flex } as CSSProperties;
  return <span className="smoac-skeleton-bar" style={style} />;
}

function SectionPanelSkeleton({ rows }: { rows: string[] }) {
  return (
    <section className="profile-section profile-section--panel">
      <Bar width="9rem" height="1.2rem" />
      {rows.map((width, index) => (
        <Bar key={index} width={width} height="0.9rem" marginTop="0.7rem" />
      ))}
    </section>
  );
}

export function TrainerProfileSkeleton() {
  return (
    <div role="status" aria-busy="true">
      <span className="sr-only">Loading specialist profile</span>
      <div className="profile-page--styled" aria-hidden="true">
        <section className="profile-hero relative w-full">
          <div className="profile-hero__stage relative w-full">
            <div
              className="smoac-skeleton-fill"
              style={{ position: "absolute", inset: 0 }}
            />
            <div className="profile-hero__identity absolute inset-x-0 bottom-0 z-10">
              <div className="mx-auto max-w-7xl profile-hero__identity-inner px-4 sm:px-6">
                <div className="profile-hero__identity-row">
                  <div className="profile-hero__avatar smoac-skeleton-fill" />
                  <div className="profile-hero__identity-copy min-w-0 flex-1">
                    <Bar width="min(15rem, 68%)" height="1.55rem" />
                    <Bar width="42%" height="1rem" marginTop="0.35rem" />
                    <Bar width="34%" height="0.85rem" marginTop="0.3rem" />
                    <Bar width="26%" height="0.85rem" marginTop="0.3rem" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="profile-hero__content relative px-4 pb-5 sm:px-6 sm:pb-7 lg:pb-8">
            <div className="mx-auto max-w-7xl">
              <div className="profile-hero__offer">
                <div className="profile-hero__offer-row">
                  <Bar width="8.5rem" height="1rem" />
                  <span />
                  <Bar width="5.5rem" height="1.05rem" />
                </div>
                <div className="profile-hero__offer-actions">
                  <Bar width="100%" height="2.9rem" borderRadius="0.85rem" />
                  <Bar width="100%" height="2.9rem" borderRadius="0.85rem" />
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-4 pb-16 pt-3 sm:px-6 sm:pb-20 sm:pt-5 lg:py-12">
          <div className="profile-content profile-content--streamlined min-w-0 max-w-3xl">
            <div className="profile-sheet-tabs">
              <div className="profile-sheet-tabs__list">
                {["Overview", "Services", "Reviews", "FAQs"].map((label) => (
                  <Bar
                    key={label}
                    flex="1 1 0"
                    height="2.15rem"
                    borderRadius="9999px"
                  />
                ))}
              </div>
              <SectionPanelSkeleton rows={["100%", "86%", "62%"]} />
              <SectionPanelSkeleton rows={["74%", "100%", "48%"]} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
