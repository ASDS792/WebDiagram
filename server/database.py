from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

# 1. Указываем, где будет лежать файл базы данных (создастся сам в папке проекта)
SQLALCHEMY_DATABASE_URL = "sqlite:///./local.db"

# 2. Создаем подключение. Аргумент check_same_thread нужен только для SQLite
engine = create_engine(
    SQLALCHEMY_DATABASE_URL, connect_args={"check_same_thread": False}
)

# 3. Создаем фабрику сессий (через сессии мы будем делать запросы к БД)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# 4. Базовый класс, от которого мы будем наследовать наши таблицы
Base = declarative_base()

# 5. Функция-генератор, которая открывает соединение с БД для каждого запроса и закрывает его в конце
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
