-- A new filter: how big the business should be. Small to medium is the default, aimed at real shops, not factories.

alter table searches add column size text not null default 'small' check (size in ('small', 'any'));
drop index one_row_per_search;
create unique index one_row_per_search on searches (workspace_id, buyer_type, country, product_id, product_text, size);
