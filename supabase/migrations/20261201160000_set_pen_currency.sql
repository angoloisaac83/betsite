alter table public.platform_settings
  drop constraint if exists platform_settings_currency_check;

alter table public.platform_settings
  add constraint platform_settings_currency_check
  check (currency in ('PEN', 'NGN', 'USD', 'GBP', 'EUR', 'GHS', 'KES', 'ZAR'));

alter table public.platform_settings
  alter column currency set default 'PEN';

update public.platform_settings
set currency = 'PEN'
where id = 'global';

alter table public.orders
  alter column currency set default 'PEN';
