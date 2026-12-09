CREATE TABLE wakeups (
  person TEXT NOT NULL CHECK (person IN ('runner_a', 'runner_b', 'runner_c')),
  day TEXT NOT NULL,
  success INTEGER NOT NULL CHECK (success IN (0, 1)),
  PRIMARY KEY (person, day)
);
