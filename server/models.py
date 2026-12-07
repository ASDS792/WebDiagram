from sqlalchemy import Column, Integer, String
from database import Base

class VisitorsStats(Base):
    # Имя таблицы в SQLite (как на вашем скриншоте)
    __tablename__ = "visitors_stats" 

    # Колонки таблицы из DBeaver
    id = Column(Integer, primary_key=True, index=True)
    day_of_week = Column(String, nullable=False)  # Понедельник, Вторник...
    visitors = Column(Integer, nullable=False)     # 1250, 1420...
