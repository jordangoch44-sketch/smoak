import { ExploreMapVeil } from "@/components/explore/ExploreMapVeil";
import { TrainerCardSkeletonList } from "@/components/trainers/TrainerCardSkeleton";
import { FilterIcon, SearchIcon } from "@/components/ui/icons";
import { EXPLORE_SEARCH_PLACEHOLDER } from "@/lib/explore-search-prompts";

function ExploreLoadingSearchRow() {
  return (
    <div className="explore-toolbar">
      <div className="explore-search-row">
        <div className="explore-search-shell">
          <div className="explore-search-shell__field">
            <SearchIcon className="explore-search-shell__icon" />
            <input
              type="search"
              readOnly
              tabIndex={-1}
              placeholder={EXPLORE_SEARCH_PLACEHOLDER}
              aria-label="Search specialists by name or business"
              className="smoac-control explore-search-shell__input"
            />
          </div>
        </div>
        <div
          className="explore-filters-icon-btn"
          aria-hidden
        >
          <FilterIcon className="explore-filters-icon-btn__icon" />
        </div>
      </div>
    </div>
  );
}

function ExploreLoadingMap() {
  return (
    <div className="explore-map explore-map--hero" aria-hidden>
      <div className="explore-map__stage">
        <ExploreMapVeil show />
      </div>
    </div>
  );
}

/**
 * Same Search chrome as the live page while the catalog streams in.
 * The map stays covered, and shimmers if that wait runs long.
 */
export function ExploreRouteLoading() {
  return (
    <>
      <div
        className="explore-page explore-page--results explore-page--map-hero explore-page--map-shell explore-page--loading explore-loading-shell explore-loading-shell--phone"
        aria-busy="true"
      >
        <div className="explore-page__content explore-page__content--map-hero">
          <section className="explore-map-hero" aria-label="Search map">
            <ExploreLoadingMap />
            <div className="explore-map-hero__controls">
              <ExploreLoadingSearchRow />
            </div>
          </section>
          <div className="explore-split">
            <div className="explore-split__cta-dock">
              <div className="explore-split__cta">
                <span className="explore-split__cta-label">See results</span>
                <span className="explore-split__cta-chevron" aria-hidden>
                  ⌃
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        className="explore-page explore-page--results explore-page--desktop-split explore-page--loading explore-loading-shell explore-loading-shell--desktop"
        aria-busy="true"
      >
        <div className="explore-page__content explore-page__content--desktop-split">
          <div className="explore-page__layout explore-page__layout--split">
            <aside className="explore-page__map-rail" aria-label="Search map">
              <div className="explore-page__map-rail-inner">
                <div className="explore-map explore-map--column" aria-hidden>
                  <div className="explore-map__stage">
                    <ExploreMapVeil show />
                  </div>
                </div>
                <div className="explore-page__map-rail-controls">
                  <ExploreLoadingSearchRow />
                </div>
              </div>
            </aside>
            <div className="explore-page__results-rail">
              <main className="explore-page__results">
                <span className="sr-only" role="status">
                  Loading specialists
                </span>
                <div className="explore-results-heading">
                  <div className="explore-results-heading__copy">
                    <h2 className="explore-results-heading__title">
                      Top experts near you
                    </h2>
                  </div>
                </div>
                <div className="explore-results-stack explore-results-stack--split">
                  <TrainerCardSkeletonList
                    count={6}
                    className="trainer-card-list--split-rail"
                  />
                </div>
              </main>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
