import { useState } from 'react';
import { UserRound } from 'lucide-react';
import type { DemoPlayer } from '../data/scenario';
import styles from './PlayerAvatar.module.css';

type PlayerAvatarProps = { player: Pick<DemoPlayer, 'name' | 'photo'>; size?: 'small' | 'medium' | 'large' };

export function PlayerAvatar({ player, size = 'medium' }: PlayerAvatarProps) {
  const [failed, setFailed] = useState(false);
  const showPhoto = Boolean(player.photo) && !failed;

  return (
    <span className={`${styles.avatar} ${styles[size]}`} role="img" aria-label={`Retrato de ${player.name}`}>
      {showPhoto ? (
        <img src={player.photo} alt="" onError={() => setFailed(true)} />
      ) : (
        <UserRound aria-hidden="true" strokeWidth={1.55} />
      )}
    </span>
  );
}
