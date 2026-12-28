create table if not exists users(id text primary key, org text not null, role text not null, name text unique, salt blob, hash text, locale text);
create table if not exists tokens(token text primary key,user text references users(id),expires text);
create table if not exists tours(id text primary key,org text not null,draft text not null,revision integer not null);
create table if not exists versions(id text primary key,tour text references tours(id),number integer,body text not null,unique(tour,number));
create table if not exists assignments(id text primary key,version text references versions(id),guide text references users(id),start text,size integer,language text);
create table if not exists events(seq integer primary key,assignment text references assignments(id),id text,kind text,at text,stop text,note text,unique(assignment,id));
create trigger if not exists freeze_version before update on versions begin select raise(abort,'immutable'); end;
create table if not exists calendar_entries(id text primary key,guide text not null,start text not null,minutes integer not null,theme text,party integer,status text not null,expires integer);
create table if not exists request_stops(request_id text primary key references calendar_entries(id), places text not null);
create table if not exists booking_contacts(
 booking text primary key references calendar_entries(id), guest text not null, email text not null,
 phone text not null, source text not null, creator text, preferred text not null,
 request_key text not null unique, fingerprint text not null
);
create index if not exists booking_email on booking_contacts(email);
create table if not exists booking_changes(
 seq integer primary key, booking text not null references calendar_entries(id),
 actor text not null, action text not null, old_guide text, new_guide text, reason text not null, at text not null
);
create table if not exists quotes(
 booking text references calendar_entries(id), version integer, party integer not null,
 rates text not null, extras text not null, total integer not null, actor text, created text,
 primary key(booking,version));
create table if not exists checkout_links(booking text primary key references calendar_entries(id),token text unique not null,expires integer not null);
create table if not exists demo_payments(booking text references calendar_entries(id),attempt text,
 version integer not null,choice text not null,amount integer not null,success integer not null,created text,
 primary key(booking,attempt));
create table if not exists contact_messages(id text primary key,name text,email text,subject text,message text,created text);
create table if not exists newsletter_subscribers(email text primary key,name text,consented text);
create table if not exists booking_notifications (
 booking text not null references calendar_entries(id),
 event text not null check(event in ('request_received','payment_ready','booking_confirmed')),
 created text,
 read_at text,
 primary key(booking,event)
);
