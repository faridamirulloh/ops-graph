import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { MapPinIcon } from "@phosphor-icons/react/dist/ssr/MapPin";
import type { RecoveryCandidate } from "../lib/types";
import styles from "./RecoveryCandidates.module.scss";

export function RecoveryCandidates({
  candidates,
  requiredCapabilities,
}: {
  candidates: RecoveryCandidate[];
  requiredCapabilities: string[];
}) {
  if (candidates.length === 0) {
    return (
      <div className={styles.empty}>
        <img src="/assets/robot-arm-icon.png" alt="" />
        <strong>No compatible recovery robot</strong>
        <p>No available robot currently provides every required capability.</p>
      </div>
    );
  }

  const [recommended, ...alternates] = candidates;

  return (
    <div className={styles.wrapper}>
      <article className={styles.recommended}>
        <div className={styles.recommendedLabel}>Recommended</div>
        <div className={styles.robotSummary}>
          <img src="/assets/robot-arm.png" alt="Industrial recovery robot" />
          <div>
            <strong>{recommended.name}</strong>
            <span><MapPinIcon size={13} /> {recommended.sameZone ? "Same zone" : recommended.zone}</span>
          </div>
          <b>{recommended.workload}%<small>workload</small></b>
        </div>
        <ul>
          {requiredCapabilities.map((capability) => (
            <li key={capability}><CheckCircleIcon size={20} weight="fill" /> {capability}</li>
          ))}
        </ul>
      </article>

      {alternates.length ? (
        <div className={styles.alternates}>
          <span>Alternate option</span>
          {alternates.map((candidate) => (
            <article key={candidate.id}>
              <img src="/assets/robot-arm.png" alt="" />
              <div>
                <strong>{candidate.name}</strong>
                <small>{candidate.sameZone ? "Same zone" : candidate.zone}</small>
              </div>
              <b>{candidate.workload}%<small>workload</small></b>
            </article>
          ))}
        </div>
      ) : null}
    </div>
  );
}
