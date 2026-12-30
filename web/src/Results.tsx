import type { Chosen } from "./App";
import type {
  FleetResult,
  Moment,
  Opportunity,
  PageConstants,
  Reason,
  SatelliteResult,
} from "./engine";
import { age, clock, day, dayAndClock, degrees, timing } from "./format";
import { OpportunityWorking, OriginOf, PAGES, ReasonWorking } from "./Working";

interface Props {
  result: FleetResult;
  constants: PageConstants;
  chosen: Chosen | null;
  onChoose: (norad: number, index: number, moment: Moment) => void;
}

export function Results({ result, constants, chosen, onChoose }: Props) {
  if (result.all_too_old) {
    const limit = constants.elements_age_max.value;
    return (
      <p className="too-old" role="alert" data-testid="too-old">
        This orbit data is too old. Every satellite's elements are more than {limit} days old, so no
        opportunity can be worked out. Load the page again when CelesTrak can be reached.
      </p>
    );
  }

  const rows = result.satellites.map((satellite, index) => ({ satellite, index }));
  const can: { satellite: SatelliteResult; index: number; next: Opportunity }[] = [];
  const cannot: { satellite: SatelliteResult; index: number; reason: Reason }[] = [];
  for (const { satellite, index } of rows) {
    const { outcome } = satellite;
    if (outcome.kind === "opportunities") can.push({ satellite, index, next: outcome.list[0] });
    else cannot.push({ satellite, index, reason: outcome.reason });
  }
  can.sort((a, b) => a.next.start.time - b.next.start.time);
  const hours = constants.search_length.value;

  return (
    <>
      <section aria-label="Next opportunities">
        <h2>Next opportunity of each satellite</h2>
        {can.length === 0 ? (
          <p className="empty" data-testid="none">
            No satellite has an opportunity here in the next {hours} h.
          </p>
        ) : (
          <>
            <p className="hint">
              {can.length} of {rows.length} satellites, times in UTC. Click one to see it, and how it
              was worked out.
            </p>
            <div className="row heads" data-testid="heads">
              <span>Satellite</span>
              <span>Time (UTC)</span>
              <span>Look</span>
              <span className="incidence">Incidence</span>
            </div>
            <ol className="rows">
              {can.map(({ satellite, index, next }) => {
                const { norad_id: norad, name } = satellite.satellite;
                const open = chosen?.norad === norad;
                return (
                  <li key={norad} className={open ? "open" : ""}>
                    <button
                      className="row"
                      aria-expanded={open}
                      data-testid="opportunity"
                      onClick={() => onChoose(norad, index, next.shown)}
                    >
                      <span className="name">{name}</span>
                      <span className="when">
                        <small>{day(next.start.time)}</small> {clock(next.start.time)} –{" "}
                        {clock(next.end.time)}
                      </span>
                      <span className="side">{next.shown.side}</span>
                      <span className="incidence">{degrees(next.shown.incidence_deg)}</span>
                      <span className={next.in_quality_range ? "grade good" : "grade"}>
                        {next.in_quality_range ? "quality range" : "outside quality range"}
                      </span>
                    </button>
                    <p className="timing" data-testid="timing">
                      <a href={PAGES.timing} target="_blank" rel="noreferrer">
                        {next.timing.kind === "measured" ? "Times good to " : "Error of the times: "}
                        {timing(next.timing)}
                      </a>
                    </p>
                    <Marks opportunity={next} satellite={satellite} />
                    {open && (
                      <OpportunityWorking
                        satellite={satellite}
                        opportunity={next}
                        constants={constants}
                      />
                    )}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </section>

      {cannot.length > 0 && (
        <section aria-label="No opportunity">
          <h2>No opportunity in {hours} h</h2>
          <ul className="rows">
            {cannot.map(({ satellite, index, reason }) => {
              const { norad_id: norad, name } = satellite.satellite;
              const open = chosen?.norad === norad;
              const moment = momentOf(reason);
              const text = <span className="reason">{reasonText(reason)}</span>;
              return (
                <li key={norad} className={open ? "open" : ""}>
                  {moment ? (
                    <button
                      className="row no"
                      aria-expanded={open}
                      data-testid="rejection"
                      onClick={() => onChoose(norad, index, moment)}
                    >
                      <span className="name">{name}</span>
                      {text}
                    </button>
                  ) : (
                    <div className="row no" data-testid="rejection">
                      <span className="name">{name}</span>
                      {text}
                    </div>
                  )}
                  <Marks satellite={satellite} />
                  {(open || !moment) && (
                    <ReasonWorking satellite={satellite} reason={reason} constants={constants} />
                  )}
                </li>
              );
            })}
          </ul>
          <p className="hint" data-testid="search-length">
          Search length, {hours} {constants.search_length.unit}:{" "}
          <OriginOf constant={constants.search_length} />
        </p>
      </section>
      )}

      {result.unreadable.length > 0 && (
        <p className="hint">
          Records that could not be read:{" "}
          {result.unreadable.map((u) => `${u.name} (${u.error})`).join("; ")}
        </p>
      )}
    </>
  );
}

/** What a row must say beyond its numbers: a cut end, or a search that stopped early. */
function Marks(props: { satellite: SatelliteResult; opportunity?: Opportunity }) {
  const { stopped_by: stop, searched_to } = props.satellite;
  const marks: string[] = [];
  if (props.opportunity?.start.cut) marks.push("Already open when the search began.");
  if (props.opportunity?.end.cut) marks.push("Still open when the search stopped.");
  const until = `Searched only to ${dayAndClock(searched_to)} UTC`;
  if (stop.kind === "elements_age_out") {
    marks.push(`${until}: its orbit data is ${stop.age.limit.value} days old by then.`);
  }
  if (stop.kind === "orbit_model_fails" && searched_to > props.satellite.satellite.epoch) {
    marks.push(`${until}: the orbit model fails there. ${stop.error}.`);
  }
  if (marks.length === 0) return null;
  return <p className="marks">{marks.join(" ")}</p>;
}

/** The moment a reason is about, which a click on it shows. */
function momentOf(reason: Reason): Moment | null {
  switch (reason.kind) {
    case "never_rises":
    case "too_far_to_the_side":
      return reason.at;
    case "squint_beyond_limit":
      return reason.squint?.at ?? null;
    default:
      return null;
  }
}

function reasonText(reason: Reason): string {
  switch (reason.kind) {
    case "orbit_model_fails":
      return `Its orbit data cannot be used. It is ${age(reason.age_days)} old.`;
    case "elements_too_old":
      return `Orbit data ${age(reason.age.measured)} old, limit ${reason.age.limit.value} days`;
    case "never_rises":
      return `Never above the horizon: ${degrees(reason.elevation.measured)} at its highest`;
    case "too_far_to_the_side":
      return `Too far to the side: closest pass ${degrees(reason.incidence.measured)} incidence, limit ${reason.incidence.limit.value}°`;
    case "squint_beyond_limit":
      return reason.squint
        ? `Squint beyond its limit while incidence is within its own: ${degrees(reason.squint.check.measured)} at least, limit ${reason.squint.check.limit.value}°`
        : `Too steep in the part searched: ${degrees(reason.least_incidence.measured)} incidence, limit ${reason.least_incidence.limit.value}°`;
  }
}
