import { biography, leadershipSources, type Person } from "@/lib/leadership";
import { Icon } from "./Atlas";
import s from "./LeadershipLinks.module.css";

export function PersonalLinks({ person, named = false }: { person: Person; named?: boolean }) {
  const url = biography(person);
  if (!url && !person.linkedin) return null;
  return (
    <div className={s.profiles}>
      {url && (
        <a href={url} rel="noopener noreferrer" target="_blank" aria-label={person.name + " · Wikipedia"}>
          {named && person.name + " · "}Wikipedia <Icon name="arrow" />
        </a>
      )}
      {person.linkedin && (
        <a
          href={person.linkedin}
          rel="noopener noreferrer"
          target="_blank"
          aria-label={person.name + " · LinkedIn"}
        >
          {named && person.name + " · "}LinkedIn <Icon name="arrow" />
        </a>
      )}
    </div>
  );
}

export function LeadershipSources({ people }: { people: Person[] }) {
  const sources = leadershipSources(people);
  if (!sources.length) return null;
  return (
    <details className={s.sources}>
      <summary>Role &amp; Affiliation Sources ({sources.length})</summary>
      {sources.map(({ url, label, claims }) => (
        <div key={url}>
          <a target="_blank" rel="noopener noreferrer" href={url}>
            {label} <Icon name="arrow" />
          </a>
          <small>{claims.join(" / ")}</small>
        </div>
      ))}
    </details>
  );
}
