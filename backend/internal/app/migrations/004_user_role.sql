-- Роль, которую пользователь выбрал при первом входе: покупатель или фермер.
-- Пустая строка: ещё не выбрал (старые аккаунты видят и заказы, и кабинет).
ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT '' CHECK (role IN ('', 'buyer', 'farmer'));
