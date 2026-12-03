ALTER TABLE sessions ADD COLUMN start_time TEXT
  CHECK(start_time IS NULL OR (
    length(start_time) = 5
    AND start_time GLOB '[0-2][0-9]:[0-5][0-9]'
    AND substr(start_time, 1, 2) <= '23'
  ));
