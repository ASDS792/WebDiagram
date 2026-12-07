import os
import shutil
import time
from fastapi import FastAPI, Depends, HTTPException, Query, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from sqlalchemy import inspect, text
import pandas as pd
import models
from database import engine, get_db

app = FastAPI()

# Создаем локальную папку 'uploads' внутри проекта, если её ещё нет
UPLOAD_DIR = "uploads"
os.makedirs(UPLOAD_DIR, exist_ok=True)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 1. ИСПРАВЛЕННЫЙ ЭНДПОИНТ: ЗАГРУЗКА И ПЕРВИЧНОЕ СОХРАНЕНИЕ EXCEL (POST)
@app.post("/api/upload-excel")
def upload_excel_file(file: UploadFile = File(...)):
    if not (file.filename.endswith('.xlsx') or file.filename.endswith('.xls')):
        raise HTTPException(status_code=400, detail="Разрешены только файлы Excel")
    
    # Генерируем железно уникальное имя на основе текущих секунд времени [cite: 5]
    timestamp = int(time.time())
    unique_filename = f"excel_{timestamp}_{file.filename}"
    file_path = os.path.join(UPLOAD_DIR, unique_filename)

    with open(file_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)
        
    try:
        df = pd.read_excel(file_path, header=None)
        categories = []
        values = []
        
        # Защищенный перебор строк
        for index, row in df.iterrows():
            if len(row) >= 2 and pd.notna(row[0]) and pd.notna(row[1]):
                try:
                    val = float(row[1])
                    categories.append(str(row[0]))
                    values.append(val)
                except ValueError:
                    continue  # Пропускаем шапки текста
                    
        if not categories:
            raise HTTPException(status_code=400, detail="В файле не найдено числовых данных во второй колонке")
            
        return {
            "filename": unique_filename,
            "categories": categories,
            "values": values
        }
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка парсинга файла: {str(e)}")


# 2. ИСПРАВЛЕННЫЙ ЭНДПОИНТ: ЖИВОЕ ЧТЕНИЕ EXCEL ПРИ ПЕРЕЗАГРУЗКЕ СТРАНИЦЫ (GET)
@app.get("/api/get-excel-data")
def get_live_excel_data(filename: str = Query(...)):
    file_path = os.path.join(UPLOAD_DIR, filename)
    
    # Если файла физически нет в папке, отдаем красивую 404 ошибку
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Файл не найден на сервере")
        
    try:
        # Читаем точно так же безопасно, отсеивая мусор и текстовые шапки
        df = pd.read_excel(file_path, header=None)
        categories = []
        values = []
        
        for index, row in df.iterrows():
            if len(row) >= 2 and pd.notna(row[0]) and pd.notna(row[1]):
                try:
                    val = float(row[1])
                    categories.append(str(row[0]))
                    values.append(val)
                except ValueError:
                    continue
                    
        if not categories:
            raise HTTPException(status_code=400, detail="В сохраненном файле не найдено числовых данных")
            
        return {
            "categories": categories,
            "values": values
        }
    except HTTPException as he:
        raise he
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка живого чтения Excel: {str(e)}")


# 3. ВАШИ СТАРЫЕ ЭНДПОИНТЫ ДЛЯ SQL (БЕЗ ИЗМЕНЕНИЙ)
@app.get("/api/chart-data")
def get_dynamic_chart_data(table_name: str = Query(...), db: Session = Depends(get_db)):
    try:
        inspector = inspect(engine)
        if table_name not in inspector.get_table_names():
            raise HTTPException(status_code=400, detail="Таблица не существует")
        result = db.execute(text(f"SELECT * FROM {table_name}")).fetchall()
        if not result:
            return {"categories": [], "values": []}
        sample_row = result[0]
        if len(sample_row) >= 3:
            categories = [str(row[1]) for row in result]
            values = [float(row[2]) for row in result]
        else:
            categories = [str(row[0]) for row in result]
            values = [float(row[1]) for row in result]
        return {"categories": categories, "values": values}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка чтения таблицы {table_name}: {str(e)}")

@app.get("/api/get-tables")
def get_all_tables():
    try:
        inspector = inspect(engine)
        tables = inspector.get_table_names()
        return {"tables": tables}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ошибка получения таблиц: {str(e)}")
