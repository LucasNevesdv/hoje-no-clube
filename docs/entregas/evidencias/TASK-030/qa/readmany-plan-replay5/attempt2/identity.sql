SELECT occurrence_id,person_id::text,club_id,initial_state FROM save_effective_player_identities
      WHERE account_id=$1 AND save_id=$2 AND (person_id=ANY($3::uuid[]) OR occurrence_id=ANY($4::text[]) OR club_id=ANY($5::text[]))
