-- Keep outstanding arrangements stable as suggested payments are completed.
CREATE TABLE payment_plan (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  balance_key TEXT NOT NULL,
  transfers TEXT NOT NULL
);
