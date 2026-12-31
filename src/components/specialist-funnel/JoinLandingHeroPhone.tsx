const MAP_SCREEN_SRC = "/smoac-map-screen-asset-pins.webp";
const MAP_SCREEN_WIDTH = 780;
const MAP_SCREEN_HEIGHT = 1688;

export function JoinLandingHeroPhone() {
  return (
    <section className="join-landing__device" aria-hidden="true">
      <div className="join-landing__device-glow" />
      <div className="join-landing__device-crop">
        <div className="join-landing__iphone">
          <span className="join-landing__iphone-btn join-landing__iphone-btn--silent" />
          <span className="join-landing__iphone-btn join-landing__iphone-btn--vol-up" />
          <span className="join-landing__iphone-btn join-landing__iphone-btn--vol-down" />
          <span className="join-landing__iphone-btn join-landing__iphone-btn--power" />
          <div className="join-landing__iphone-frame">
            <div className="join-landing__iphone-bezel">
              <div className="join-landing__iphone-screen">
                <img
                  src={MAP_SCREEN_SRC}
                  alt=""
                  width={MAP_SCREEN_WIDTH}
                  height={MAP_SCREEN_HEIGHT}
                  decoding="async"
                  fetchPriority="low"
                  draggable={false}
                  className="join-landing__iphone-map"
                />
                <span className="join-landing__iphone-island">
                  <span className="join-landing__iphone-lens" />
                </span>
                <span className="join-landing__iphone-sheen" />
              </div>
            </div>
          </div>
        </div>
        <div className="join-landing__device-fade" />
      </div>
    </section>
  );
}
