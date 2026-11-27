import { useState } from 'react';
import type { Club } from '../data/scenario';
import styles from './ClubCrest.module.css';

type ClubCrestProps = { club: Club; size?: 'small' | 'medium' | 'large'; className?: string };

export function ClubCrest({ club, size = 'medium', className = '' }: ClubCrestProps) {
  const [failed, setFailed] = useState(false);

  return (
    <span className={`${styles.crest} ${styles[size]} ${className}`} aria-hidden="true">
      {!failed && <img src={club.crest} alt="" onError={() => setFailed(true)} />}
      {failed && <span>{club.shortName.slice(0, 3).toUpperCase()}</span>}
    </span>
  );
}
