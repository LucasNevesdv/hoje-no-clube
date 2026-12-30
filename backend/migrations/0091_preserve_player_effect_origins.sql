-- Per-match origins are receipts, not a mutable projection. Save deletion still cascades.
REVOKE DELETE ON save_player_effect_batches FROM futebas_app;
