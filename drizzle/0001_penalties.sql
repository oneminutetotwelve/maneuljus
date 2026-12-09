CREATE TABLE penalty_weeks (
  week TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL,
  runner_a INTEGER NOT NULL CHECK (runner_a BETWEEN 0 AND 7),
  runner_b INTEGER NOT NULL CHECK (runner_b BETWEEN 0 AND 7),
  runner_c INTEGER NOT NULL CHECK (runner_c BETWEEN 0 AND 7)
);
--> statement-breakpoint
CREATE TABLE penalty_overrides (
  week TEXT NOT NULL,
  person TEXT NOT NULL CHECK (person IN ('runner_a', 'runner_b', 'runner_c')),
  amount INTEGER NOT NULL CHECK (amount >= 0 AND amount <= 9007199254740991),
  PRIMARY KEY (week, person)
);
