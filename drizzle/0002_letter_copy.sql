CREATE TABLE letter_copy (
  target TEXT PRIMARY KEY CHECK (target IN ('default', 'idle', 'runner_a', 'runner_b', 'runner_c')),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 400)
);
