-- A sub-filter under "Medical suppliers": which doctor specialty to target, such as neurosurgeons.
-- Null means no specialty was chosen (or the buyer type is not "Medical suppliers").

alter table searches add column specialty text;
drop index one_row_per_search;
create unique index one_row_per_search on searches (workspace_id, buyer_type, country, product_id, product_text, size, specialty);
