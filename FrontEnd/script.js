let sheetsList = [];          // Список всех листов: [{ id: "...", name: "...", widgets: [...] }]
let currentSheetId = null;    // ID активного листа в данный момент
const canvasWindow = document.querySelector(".canvas");
const canvas_scene = document.querySelector(".canvas-scene");
const propertyPanel = document.querySelector(".property");
// Находим обе кнопки по новым классам из HTML
const excelBtn = document.querySelector(".excel-btn");
const sqlBtn = document.querySelector(".sql-btn");

// Вешаем dragstart на кнопку Excel (оставляем твой оригинальный маркер)
if (excelBtn) {
    excelBtn.addEventListener("dragstart", function(event) {
        event.dataTransfer.setData("text/plain", "chart-widget-trigger");
    });
}

// ИЗМЕНЕНИЕ: Для SQL передаем новый уникальный маркер
if (sqlBtn) {
    sqlBtn.addEventListener("dragstart", function(event) {
        event.dataTransfer.setData("text/plain", "sql-chart-trigger");
    });
}
const chartsList = []; 
let currentScale = 1.0;
let activeWidgetData = null; // Храним объект { node, chart } активного виджета
// Переменные для отслеживания перемещения (панорамирования) холста
let isPanning = false;     // Включен ли режим сдвига прямо сейчас
let panStartX = 0;         // Начальная точка клика мыши по X
let panStartY = 0;         // Начальная точка клика мыши по Y
let sceneOffsetX = 0;      // Накопленное смещение сцены по X
let sceneOffsetY = 0;      // Накопленное смещение сцены по Y


// 1. Обработка зума колесиком
// 1. Управление масштабом (зум)
// canvasWindow.addEventListener("wheel", function(event) {
//     if (isPanning) return; // Блокируем зум при панорамировании

//     event.preventDefault(); 
//     const zoomStep = 0.05;
//     const oldScale = currentScale;

//     if (event.deltaY < 0) {
//         currentScale += zoomStep; 
//     } else {
//         currentScale -= zoomStep; 
//     }
//     currentScale = Math.max(0.2, Math.min(3.0, currentScale));

//     // Масштабируем фоновую сетку (она никогда не улетит)
//     canvas_scene.style.transform = `scale(${currentScale})`;

//     // СИНХРОНИЗАЦИЯ: Принудительно меняем размеры и координаты каждого виджета
//     chartsList.forEach(item => {
//         // Вычисляем исходные координаты виджета без старого масштаба
//         const origLeft = parseFloat(item.node.style.left) / oldScale;
//         const origTop = parseFloat(item.node.style.top) / oldScale;
//         const origWidth = item.origWidth || 320;
//         const origHeight = item.origHeight || 240;

//         // Применяем новые размеры с учетом нового масштаба
//         item.node.style.left = (origLeft * currentScale) + "px";
//         item.node.style.top = (origTop * currentScale) + "px";
//         item.node.style.width = (origWidth * currentScale) + "px";
//         item.node.style.height = (origHeight * currentScale) + "px";

//         // Заставляем график ECharts перерисоваться под новый физический размер
//         item.chart.resize();
//     });
// });


// 2. Разрешаем Dragover на сцене
canvas_scene.addEventListener("dragover", function(event) {
    const types = event.dataTransfer.types;
    
    // Защита: разрешаем сброс, если это файлы ИЛИ если types содержит текстовые маркеры браузера
    if (types.includes("Files") || types.includes("text/plain") || types.includes("text/html") || types.length === 0) {
        event.preventDefault(); // Теперь холст без проблем примет и файл, и виджет
    }
});

// Функция для обновления элементов управления в правой панели .property
function updatePropertyPanel() {
    propertyPanel.innerHTML = "";

    // Текстовая заглушка, если ни один график не выбран
    if (!activeWidgetData) {
        propertyPanel.innerHTML = "<h3>Свойства</h3><p style='color:#999; font-size:13px;'>Кликните на диаграмму, чтобы изменить её свойства</p>";
        return;
    }

    const { chart } = activeWidgetData;
    const currentOption = chart.getOption(); // Считываем текущую конфигурацию активного ECharts

    propertyPanel.innerHTML = "<h3>Настройка графика</h3>";
// НАСТРОЙКА 2: Изменение типа диаграммы (Столбцы / Линии / Круговая)
    const typeGroup = document.createElement("div");
    typeGroup.classList.add("property-group");
    
    const typeLabel = document.createElement("label");
    typeLabel.innerText = "Тип диаграммы:";
    
    const typeSelect = document.createElement("select");
    const optBar = new Option("Столбчатая (Bar)", "bar");
    const optLine = new Option("Линейная (Line)", "line");
    const optPie = new Option("Круговая (Pie)", "pie");
    
    typeSelect.add(optBar);
    typeSelect.add(optLine);
    typeSelect.add(optPie);
    
   // Проверяем и массив, и одиночный объект серии
const currentActiveSer = Array.isArray(currentOption.series) ? currentOption.series[0] : currentOption.series;
typeSelect.value = currentActiveSer ? currentActiveSer.type : "bar";
    
    typeGroup.appendChild(typeLabel);
    typeGroup.appendChild(typeSelect);
    propertyPanel.appendChild(typeGroup);

    typeSelect.addEventListener("change", function(e) {
        if (!activeWidgetData || !activeWidgetData.chart) return;
        const chart = activeWidgetData.chart;
        const currentOpt = chart.getOption() || {};
        
        let categories = [];
        let values = [];
        
        if (currentOpt.xAxis && currentOpt.xAxis[0] && currentOpt.xAxis[0].data) {
            categories = currentOpt.xAxis[0].data;
            values = currentOpt.series[0].data || [];
        } else if (currentOpt.series && currentOpt.series[0] && currentOpt.series[0].data) {
            // Если переключаемся С круговой диаграммы
            currentOpt.series[0].data.forEach(item => {
                categories.push(item.name || "");
                values.push(item.value !== undefined ? item.value : item);
            });
        }

        const targetType = e.target.value;

       if (targetType === "pie") {
            const pieData = categories.map((cat, idx) => {
                const val = values[idx];
                return { name: cat, value: typeof val === 'object' ? val.value : val };
            });

            chart.setOption({
                xAxis: { show: false }, 
                yAxis: { show: false },
                // ТОЧЕЧНОЕ ДОБАВЛЕНИЕ: принудительно выключаем легенду в самом ECharts при смене типа
                legend: { show: false }, 
                series: [{
                    type: 'pie',
                    radius: '70%',
                    data: pieData,
                    barWidth: null
                }]
            }, true); 
        } else {
            const flatValues = values.map(v => typeof v === 'object' ? v.value : v);

            chart.setOption({
                xAxis: { show: true, type: 'category', data: categories, axisLabel: { interval: 0, rotate: 30 } },
                yAxis: { show: true, type: 'value' },
                series: [{
                    type: targetType,
                    radius: null,
                    data: flatValues,
                    barWidth: "50%"
                }]
            }, true);
        }
        updatePropertyPanel(); 
        saveCanvasState();  
    });
    // НАСТРОЙКА 1: Выбор цвета столбцов или линий (ПОЛНОСТЬЮ ИСПРАВЛЕННЫЙ ВАРИАНТ)
    const colorGroup = document.createElement("div");
    colorGroup.classList.add("property-group");
    
    const colorLabel = document.createElement("label");
    colorLabel.innerText = "Цвет данных:";
    
    const colorInput = document.createElement("input");
    colorInput.type = "color";
    
    // ИСПРАВЛЕНИЕ: Безопасное извлечение цвета. Защищает палитру от сброса в чёрный цвет!
    const seriesObj = currentOption.series ? currentOption.series[0] : {};
    const chartType = seriesObj.type || "bar";
    let currentChartColor = "#5470c6"; // Дефолтный синий цвет ECharts

    if (chartType === "pie") {
        // У круговой диаграммы цвета берутся из общей палитры ECharts, ставим дефолт для первого сектора
        currentChartColor = (currentOption.color && currentOption.color[0]) || "#5470c6";
    } else if (chartType === "line") {
        // У линейного графика цвет может лежать в series.lineStyle.color или самом series.color
        currentChartColor = seriesObj.lineStyle?.color || seriesObj.color || "#5470c6";
    } else {
        // Для столбцов (bar) оставляем вашу оригинальную логику контуров и штриховок
        currentChartColor = seriesObj.itemStyle?.color || seriesObj.color || "#5470c6";
        if (currentChartColor === "transparent" || typeof currentChartColor === "object") {
            currentChartColor = seriesObj.itemStyle?.borderColor || "#5470c6";
        }
    }
    
    // Защита: если ECharts вернул некорректный формат цвета, не даем инпуту упасть в черный
    if (typeof currentChartColor !== "string" || !currentChartColor.startsWith("#")) {
        currentChartColor = "#5470c6";
    }
    colorInput.value = currentChartColor;
    
    colorGroup.appendChild(colorLabel);
    colorGroup.appendChild(colorInput);
    propertyPanel.appendChild(colorGroup);

   colorInput.addEventListener("input", function(e) {
        if (!activeWidgetData || !activeWidgetData.chart) return;
        const activeChart = activeWidgetData.chart;
        
        // Считываем текущие настройки графика
        const currentOpt = activeChart.getOption() || {};
        const serStyle = currentOpt.series ? (Array.isArray(currentOpt.series) ? currentOpt.series[0] : currentOpt.series) : {};
        const activeType = serStyle.type || "bar";
        const selectedColor = e.target.value;

        // ТОЧЕЧНОЕ ИСПРАВЛЕНИЕ: Разделяем логику покраски для Pie и для Bar/Line
        if (activeType === "pie") {
            // Для круговой диаграммы подменяем главный цвет в палитре темы ECharts,
            // чтобы первый сектор стал выбранного цвета, а остальные пересчитались от него
            let themePalette = currentOpt.color || ["#5470c6", "#91cc75", "#fac858", "#ee6666", "#73c0de", "#3ba272", "#fc8452", "#9a60b4", "#ea7ccc"];
            if (Array.isArray(themePalette)) {
                themePalette[0] = selectedColor; // Меняем только первый/базовый цвет палитры
            }
            activeChart.setOption({
                color: themePalette,
                series: [{
                    // Сбрасываем принудительную монотонную заливку, возвращая многоцветность секторов
                    color: null,
                    itemStyle: { color: null }
                }]
            });
        } else {
            // Для Bar/Line оставляем вашу оригинальную рабочую логику Office контуров и штриховок
            if (serStyle.itemStyle?.borderColor && serStyle.itemStyle.borderColor !== "transparent") {
                // Если включен контур — красим рамку
                activeChart.setOption({ series: [{ itemStyle: { borderColor: selectedColor } }] });
            } else if (serStyle.itemStyle?.color?.image || serStyle.color?.image) {
                // Если включена штриховка — перерисовываем штриховку новым цветом
                const patternCanvas = document.createElement('canvas');
                const patternContext = patternCanvas.getContext('2d');
                patternCanvas.width = 1;
                patternCanvas.height = 6;
                patternContext.fillStyle = selectedColor;
                patternContext.fillRect(0, 0, 1, 2);
                activeChart.setOption({ 
                    series: [{ 
                        color: { image: patternCanvas, repeat: 'repeat' }, 
                        itemStyle: { color: { image: patternCanvas, repeat: 'repeat' } } 
                    }] 
                });
            } else {
                // Обычный залитый стиль
                activeChart.setOption({ series: [{ color: selectedColor, itemStyle: { color: selectedColor } }] });
            }
        }
        
        // Фиксируем изменения в памяти сессии листов
        saveCanvasState(); 
    }); 
    // НАСТРОЙКА ДЛЯ ФОНА ДИАГРАММЫ (Grid Background) — ИСПРАВЛЕННЫЙ ВАРИАНТ
    const bgChartGroup = document.createElement("div");
    bgChartGroup.classList.add("property-group");
    
    const bgChartLabel = document.createElement("label");
    bgChartLabel.innerText = "Фон области графика:";
    
    const bgChartInput = document.createElement("input");
    bgChartInput.type = "color";
    
    // ТОЧЕЧНОЕ ИСПРАВЛЕНИЕ: Извлекаем цвет фона и жестко защищаем от прозрачности/черноты
    let currentBgColor = "#ffffff"; 
    if (currentOption.grid) {
        const gridObj = Array.isArray(currentOption.grid) ? currentOption.grid[0] : currentOption.grid;
        if (gridObj && gridObj.backgroundColor && gridObj.backgroundColor !== "transparent" && gridObj.backgroundColor !== "rgba(0,0,0,0)") {
            currentBgColor = gridObj.backgroundColor;
        }
    }

    // Дополнительная проверка: если строка не является валидным HEX-кодом (например, "transparent"), принудительно ставим белый
    if (typeof currentBgColor !== "string" || !currentBgColor.startsWith("#") || currentBgColor.length !== 7) {
        currentBgColor = "#ffffff";
    }
    
    bgChartInput.value = currentBgColor;
    
    bgChartGroup.appendChild(bgChartLabel);
    bgChartGroup.appendChild(bgChartInput);
    propertyPanel.appendChild(bgChartGroup);

    // Обработчик живого изменения цвета фона графика
    bgChartInput.addEventListener("input", function(e) {
        chart.setOption({
            grid: {
                show: true, 
                backgroundColor: e.target.value
            }
        });


        saveCanvasState();
    }); //

     

    // НАСТРОЙКА 3: Показ вспомогательной сетки на фоне графика
    const gridGroup = document.createElement("div");
    gridGroup.classList.add("property-group");
    gridGroup.style.flexDirection = "row";
    gridGroup.style.alignItems = "center";
    gridGroup.style.gap = "10px";

    const gridCheckbox = document.createElement("input");
    gridCheckbox.type = "checkbox";
    gridCheckbox.id = "show-grid-prop";
    // Проверяем, включено ли отображение линий у yAxis
    gridCheckbox.checked = currentOption.yAxis && currentOption.yAxis[0].splitLine?.show !== false;

    const gridLabel = document.createElement("label");
    gridLabel.htmlFor = "show-grid-prop";
    gridLabel.innerText = "Показывать сетку";

    gridGroup.appendChild(gridCheckbox);
    gridGroup.appendChild(gridLabel);
    propertyPanel.appendChild(gridGroup);

    gridCheckbox.addEventListener("change", function(e) {
       const chart = activeWidgetData.chart;
    chart.setOption({ yAxis: { splitLine: { show: e.target.checked } } });
    
    // === ДОПИСАТЬ СЮДА ===
    saveCanvasState(); 
    });
     // НАСТРОЙКА 4: Стили столбцов в стиле Office
    const styleGroup = document.createElement("div");
    styleGroup.classList.add("property-group");
    
    const styleLabel = document.createElement("label");
    styleLabel.innerText = "Стиль столбцов:";
    
    const styleSelect = document.createElement("select");
    const optDefault = new Option("Обычный залитый", "default");
    const optOutline = new Option("Тонкие штрихи (Контур)", "outline");
    const optPattern = new Option("Горизонтальная штриховка", "pattern");
    
    styleSelect.add(optDefault);
    styleSelect.add(optOutline);
    styleSelect.add(optPattern);
    
    // Пытаемся определить текущий стиль из настроек графика
    const currentSer = currentOption.series ? currentOption.series[0] : {};
    if (currentSer.itemStyle?.decal) {
        styleSelect.value = "pattern";
    } else if (currentSer.itemStyle?.borderWidth > 0 && currentSer.color === "transparent") {
        styleSelect.value = "outline";
    } else {
        styleSelect.value = "default";
    }
    
    styleGroup.appendChild(styleLabel);
    styleGroup.appendChild(styleSelect);
    propertyPanel.appendChild(styleGroup);

    // Обработчик смены стиля столбцов
     // Обработчик смены стиля столбцов
    styleSelect.addEventListener("change", function(e) {
        const selectedStyle = e.target.value;
        
        // Получаем текущий цвет из палитры
        const colorInput = propertyPanel.querySelector('input[type="color"]');
        const activeColor = colorInput ? colorInput.value : "#5470c6";

        if (selectedStyle === "default") {
            // СТИЛЬ 1: Обычный плоский столбец
            chart.setOption({
                series: [{
                    color: activeColor,
                    itemStyle: {
                        color: activeColor,
                        borderWidth: 0
                    }
                }]
            });
        } 
        else if (selectedStyle === "outline") {
            // СТИЛЬ 2: Тонкие штрихи (Контур)
            chart.setOption({
                series: [{
                    color: "transparent", 
                    itemStyle: {
                        color: "transparent",
                        borderColor: activeColor, 
                        borderWidth: 2, 
                        borderType: "solid"
                    }
                }]
            });
        } 
        else if (selectedStyle === "pattern") {
            // СТИЛЬ 3: Горизонтальная штриховка (надежный способ через HTML Canvas паттерн)
            // Создаем виртуальный холст 1х6 пикселей для рисования одной полоски штриха
            const patternCanvas = document.createElement('canvas');
            const patternContext = patternCanvas.getContext('2d');
            patternCanvas.width = 1;
            patternCanvas.height = 6; // Расстояние между линиями штриховки в пикселях

            // Рисуем одну тонкую горизонтальную линию сверху
            patternContext.fillStyle = activeColor;
            patternContext.fillRect(0, 0, 1, 2); // 2 пикселя — толщина линии

            chart.setOption({
                series: [{
                    // Передаем созданный паттерн в качестве цвета заливки столбцов
                    color: {
                        image: patternCanvas,
                        repeat: 'repeat'
                    },
                    itemStyle: {
                        color: {
                            image: patternCanvas,
                            repeat: 'repeat'
                        },
                        borderWidth: 0
                    }
                }]
            });
        }
          // === ДОПИСАТЬ СЮДА (в самый конец события styleSelect) ===
        saveCanvasState();  
    });
    // НАСТРОЙКА: Толщина (ширина) столбцов (ОБНОВЛЕННАЯ ВЕРСИЯ С ИНДИКАТОРОМ ПРОЦЕНТОВ)
    const barWidthGroup = document.createElement("div");
    barWidthGroup.classList.add("property-group");
    
    // Создаем контейнер для подписи и вывода процентов в одну строку
    const barWidthHeader = document.createElement("div");
    barWidthHeader.style.cssText = "display: flex; justify-content: space-between; align-items: center; width: 100%; margin-bottom: 5px;";

    const barWidthLabel = document.createElement("label");
    barWidthLabel.innerText = "Ширина столбцов:";
    barWidthLabel.style.margin = "0";
    
    // Текстовый индикатор, который будет показывать точные проценты
    const barWidthValueSpan = document.createElement("span");
    barWidthValueSpan.style.cssText = "font-weight: bold; color: #5470c6; font-size: 14px;";
    
    // Считываем текущую ширину из настроек ECharts диаграммы, если её нет — ставим 50%
    const currentBarWidth = (currentOption.series && currentOption.series[0]?.barWidth) || "50%";
    const parsedBarWidthInt = parseInt(currentBarWidth);
    
    // Выводим стартовое значение в индикатор
    barWidthValueSpan.innerText = parsedBarWidthInt + "%";
    
    barWidthHeader.appendChild(barWidthLabel);
    barWidthHeader.appendChild(barWidthValueSpan);
    barWidthGroup.appendChild(barWidthHeader);
    
    const barWidthInput = document.createElement("input");
    barWidthInput.type = "range"; 
    barWidthInput.min = "10";
    barWidthInput.max = "100";
    barWidthInput.step = "5";
    barWidthInput.value = parsedBarWidthInt;
    
    barWidthGroup.appendChild(barWidthInput);
    propertyPanel.appendChild(barWidthGroup);

    if (barWidthInput) {
        barWidthInput.addEventListener("input", function(e) {
            const chart = activeWidgetData.chart;
            const finalPercentString = e.target.value + "%";
            
            // 1. Мгновенно обновляем текстовую цифру на экране рядом с ползунком
            barWidthValueSpan.innerText = finalPercentString;
            
            // 2. Применяем новую ширину к графику ECharts
            chart.setOption({ series: [{ barWidth: finalPercentString }] });
            
            // 3. Записываем изменения в LocalStorage памяти сессии
            saveCanvasState(); 
        });
    }

    // НАСТРОЙКА: Толщина шрифта подписей осей
 const fontWeightGroup = document.createElement("div");
    fontWeightGroup.classList.add("property-group");
    
    const fontWeightLabel = document.createElement("label");
    fontWeightLabel.innerText = "Оформление текста осей:";
    
    const fontWeightSelect = document.createElement("select");
    const optFontNormal = new Option("Обычный (Normal)", "normal");
    const optFontBold = new Option("Жирный (Bold)", "bold");
    const optFontItalic = new Option("Курсив (Italic)", "italic");

    
    fontWeightSelect.add(optFontNormal);
    fontWeightSelect.add(optFontBold);
    fontWeightSelect.add(optFontItalic);
    
    // Определяем текущее состояние из настроек оси X, чтобы выставить нужное значение в селекте
    const currentXLabel = (currentOption.xAxis && currentOption.xAxis[0]?.axisLabel) || {};
    if (currentXLabel.fontWeight === "bold") {
        fontWeightSelect.value = "bold";
    } else if (currentXLabel.fontStyle === "italic") {
        fontWeightSelect.value = "italic";
    } else {
        fontWeightSelect.value = "normal";
    }
    
    fontWeightGroup.appendChild(fontWeightLabel);
    fontWeightGroup.appendChild(fontWeightSelect);
    propertyPanel.appendChild(fontWeightGroup);

    fontWeightSelect.addEventListener("change", function(e) {
        const value = e.target.value;
        const currentOpt = chart.getOption() || {};
        const activeSer = currentOpt.series ? (Array.isArray(currentOpt.series) ? currentOpt.series[0] : currentOption.series) : {};
        const isPie = activeSer && activeSer.type === "pie";
        
        let fWeight = "normal";
        let fStyle = "normal";

        if (value === "bold") {
            fWeight = "bold";
        } else if (value === "italic") {
            fStyle = "italic";
        }

        if (isPie) {
            // Если это круг — меняем оформление текста для выносных подписей секторов
            chart.setOption({
                series: [{
                    label: {
                        fontWeight: fWeight,
                        fontStyle: fStyle,
                        fontSize: value === "bold" ? 13 : 12 // Чуть увеличим, если жирный
                    }
                }]
            });
        } else {
            // Для Bar/Line красим оси как обычно
            chart.setOption({
                xAxis: { axisLabel: { fontWeight: fWeight, fontStyle: fStyle, padding: [0, 0, 3, 0] } },
                yAxis: { axisLabel: { fontWeight: fWeight, fontStyle: fStyle, padding: [0, 0, 3, 0] } }
            });
        }
        saveCanvasState();
    });
     // НАСТРОЙКА КРУГА 1: Переключение в режим Кольца (Doughnut)
    const doughnutGroup = document.createElement("div");
    doughnutGroup.classList.add("property-group");
    doughnutGroup.style.flexDirection = "row";
    doughnutGroup.style.alignItems = "center";
    doughnutGroup.style.gap = "10px";

    const doughnutCheckbox = document.createElement("input");
    doughnutCheckbox.type = "checkbox";
    doughnutCheckbox.id = "show-doughnut-prop";
    
    // Проверяем, настроен ли сейчас у круга внутренний вырез (массив радиусов)
    const currentSerObj = currentOption.series ? (Array.isArray(currentOption.series) ? currentOption.series[0] : currentOption.series) : {};
doughnutCheckbox.checked = !!(currentSerObj.radius && Array.isArray(currentSerObj.radius));

    const doughnutLabel = document.createElement("label");
    doughnutLabel.htmlFor = "show-doughnut-prop";
    doughnutLabel.innerText = "Формат кольца (Doughnut)";

    doughnutGroup.appendChild(doughnutCheckbox);
    doughnutGroup.appendChild(doughnutLabel);
    propertyPanel.appendChild(doughnutGroup);

    doughnutCheckbox.addEventListener("change", function(e) {
        chart.setOption({
            series: [{
                // Если галочка стоит — делаем вырез от 40% до 70%, если нет — сплошной круг 70%
                radius: e.target.checked ? ['40%', '70%'] : '70%'
            }]
        });
        saveCanvasState();
    });

    // НАСТРОЙКА КРУГА 2: Эффект "Розы" (Разная длина секторов)
    const roseGroup = document.createElement("div");
    roseGroup.classList.add("property-group");
    roseGroup.style.flexDirection = "row";
    roseGroup.style.alignItems = "center";
    roseGroup.style.gap = "10px";

    const roseCheckbox = document.createElement("input");
    roseCheckbox.type = "checkbox";
    roseCheckbox.id = "show-rose-prop";
    
    // Проверяем, включен ли режим roseType у текущей серии
    const currentActiveSerObj = currentOption.series ? (Array.isArray(currentOption.series) ? currentOption.series[0] : currentOption.series) : {};
    roseCheckbox.checked = currentActiveSerObj.roseType === "radius";

    const roseLabel = document.createElement("label");
    roseLabel.htmlFor = "show-rose-prop";
    roseLabel.innerText = "Эффект Розы (объёмные сектора)";

    roseGroup.appendChild(roseCheckbox);
    roseGroup.appendChild(roseLabel);
    propertyPanel.appendChild(roseGroup);

    roseCheckbox.addEventListener("change", function(e) {
        chart.setOption({
            series: [{
                roseType: e.target.checked ? "radius" : false
            }]
        });
        saveCanvasState();
    });
   const currentSelectedType = typeSelect.value;

    if (currentSelectedType === "pie") {
        // ОСТАВЛЯЕМ ДЛЯ КРУГА ТОЛЬКО ТО, ЧТО НУЖНО:
        bgChartGroup.style.display = "flex";        // 1. Фон области
        fontWeightGroup.style.display = "flex";     // 2. Оформление текста
        doughnutGroup.style.display = "flex";       // 3. Формат кольца
        roseGroup.style.display = "flex";           // 4. Эффект Розы
        
        // У круговой диаграммы цвета секторов встроенные, поэтому инпут цвета прячем
        if (typeof colorGroup !== "undefined") colorGroup.style.display = "none";
        
        // ЖЕСТКО УБИРАЕМ ВСЕ ЛИШНИЕ СТОЛБЧАТЫЕ ПОЛЗУНКИ С ЭКРАНА:
        if (typeof gridGroup !== "undefined") gridGroup.style.display = "none";
        if (typeof styleGroup !== "undefined") styleGroup.style.display = "none";
        if (typeof barWidthGroup !== "undefined") barWidthGroup.style.display = "none";
        
        // Меняем подпись шрифта специально для выносок круга
        fontWeightLabel.innerText = "Оформление текста подписей:";
    } 
    else if (currentSelectedType === "line") {
        // Для линейного графика (Line) возвращаем прямоугольные свойства, но ПРЯЧЕМ свойства круга
        if (typeof colorGroup !== "undefined") colorGroup.style.display = "flex";
        bgChartGroup.style.display = "flex";
        if (typeof gridGroup !== "undefined") gridGroup.style.display = "flex";
        fontWeightGroup.style.display = "flex";
        fontWeightLabel.innerText = "Оформление текста осей:";
        
        // Жестко скрываем свойства столбцов и круга
        if (typeof styleGroup !== "undefined") styleGroup.style.display = "none";
        if (typeof barWidthGroup !== "undefined") barWidthGroup.style.display = "none";
        if (typeof doughnutGroup !== "undefined") doughnutGroup.style.display = "none";
        if (typeof roseGroup !== "undefined") roseGroup.style.display = "none";
    } 
    else {
        // Для столбцов (bar) принудительно показываем всё, кроме настроек круга
        if (typeof colorGroup !== "undefined") colorGroup.style.display = "flex";
        bgChartGroup.style.display = "flex";
        if (typeof gridGroup !== "undefined") gridGroup.style.display = "flex";
        if (typeof styleGroup !== "undefined") styleGroup.style.display = "flex";
        if (typeof barWidthGroup !== "undefined") barWidthGroup.style.display = "flex";
        fontWeightGroup.style.display = "flex";
        fontWeightLabel.innerText = "Оформление текста осей:";
        
        if (typeof doughnutGroup !== "undefined") doughnutGroup.style.display = "none";
        if (typeof roseGroup !== "undefined") roseGroup.style.display = "none";
    }   
}

// При первом запуске отрисовываем заглушку свойств
updatePropertyPanel();
// Универсальная функция для парсинга Excel файла и передачи данных в конкретный график
function parseAndLoadExcel(file, chartInstance, headerTitleElement, widgetNode) {
    if (!file) return;

    headerTitleElement.innerText = file.name;

    const reader = new FileReader();
    reader.onload = function(e) {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        const firstSheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[firstSheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

        if (jsonData.length === 0) return;

        const categories = [];
        const values = [];

        jsonData.forEach(row => {
            if (row && row[0] !== undefined && row[1] !== undefined) {
                const parsedValue = Number(row[1]);
                if (!isNaN(parsedValue) && row[0].toString().trim() !== "") {
                    categories.push(row[0].toString());
                    values.push(parsedValue);
                }
            }
        });

        const currentOpt = chartInstance.getOption();
        let currentColor = "#5470c6";
        let currentType = "bar";

        if (currentOpt.series && currentOpt.series[0]) {
            currentType = currentOpt.series[0].type || "bar";
            if (currentOpt.series[0].itemStyle && currentOpt.series[0].itemStyle.color) {
                currentColor = currentOpt.series[0].itemStyle.color;
            }
        }

        chartInstance.setOption({
            xAxis: { 
                type: 'category', 
                data: categories,
                axisLabel: { interval: 0, rotate: 30 }
            },
            yAxis: { type: 'value' },
            series: [{ type: currentType, data: values, itemStyle: { color: currentColor } }]
        }, true);

        if (activeWidgetData && activeWidgetData.node === widgetNode) {
            updatePropertyPanel();
        }
        saveCanvasState(); 
    };

    reader.readAsArrayBuffer(file);
}
// НОВАЯ ОТДЕЛЬНАЯ ФУНКЦИЯ ДЛЯ СЕРВЕРНОГО EXCEL
function uploadAndLoadServerExcel(file, chartInstance, headerTitleElement, widgetNode) {
    if (!file) return;

    headerTitleElement.innerText = "Загрузка на сервер...";

    // Упаковываем файл в FormData для отправки на Python
    const formData = new FormData();
    formData.append("file", file);

    // Безопасный адрес бэкенда, разбитый на кусочки против автосокращения
    const serverExcelUrl = "http" + "://" + "127.0.0.1:8000" + "/api/upload-excel";

    fetch(serverExcelUrl, {
        method: "POST",
        body: formData
    })
    .then(response => {
        if (!response.ok) throw new Error("Ошибка загрузки файла на бэкенд");
        return response.json();
    })
    .then(data => {
        headerTitleElement.innerText = file.name;

        // Запоминаем уникальное имя сохраненного файла в dataset виджета!
        // Это имя нам понадобится на этапе localStorage
        widgetNode.dataset.excelFilename = data.filename;

        // Считываем текущие кастомные настройки стиля из ECharts
        const currentOpt = chartInstance.getOption() || {};
        let currentColor = "#5470c6";
        let currentType = "bar";

        if (currentOpt.series && currentOpt.series[0]) {
            currentType = currentOpt.series[0].type || "bar";
            if (currentOpt.series[0].itemStyle && currentOpt.series[0].itemStyle.color) {
                currentColor = currentOpt.series[0].itemStyle.color;
            }
        }

        // Отрисовываем график по данным от Python-бэкенда
        chartInstance.setOption({
            xAxis: { 
                type: 'category', 
                data: data.categories,
                axisLabel: { interval: 0, rotate: 30 }
            },
            yAxis: { type: 'value' },
            series: [{ type: currentType, data: data.values, itemStyle: { color: currentColor } }]
        }, true);

        if (activeWidgetData && activeWidgetData.node === widgetNode) {
            updatePropertyPanel();
        }
         saveCanvasState();
    })
    .catch(error => {
        console.error("Ошибка серверного Excel:", error);
        headerTitleElement.innerText = "Ошибка загрузки Excel";
    });
}

// 3. Обработка Drop (Создание виджета + чтение Excel)
canvas_scene.addEventListener("drop", function(event) {
    event.preventDefault(); 

    // Создаем основу виджета (одинаково для обоих случаев)
    const newWidget = document.createElement("div");
    newWidget.classList.add("chart-widget");
    newWidget.id = "chart-" + Date.now();
    newWidget.style.position = "absolute";
    
    const rect = canvas_scene.getBoundingClientRect();
    const correctedX = (event.clientX - rect.left) / currentScale;
    const correctedY = (event.clientY - rect.top) / currentScale;

    newWidget.style.left = correctedX + "px";
    newWidget.style.top = correctedY + "px";
    
    newWidget.style.transform = `scale(${currentScale})`;
    newWidget.style.transformOrigin = "0 0";

    const widgetHeader = document.createElement("div");
    widgetHeader.classList.add("widget-header");
    
    const headerTitle = document.createElement("span");
    headerTitle.innerText = "Демо-данные"; 
    headerTitle.contentEditable = "true";
    headerTitle.addEventListener("mousedown", function(e) { e.stopPropagation(); });
    widgetHeader.appendChild(headerTitle);

    const deleteBtn = document.createElement("span");
    deleteBtn.classList.add("widget-delete-btn");
    deleteBtn.innerHTML = "&#10006;"; 
    widgetHeader.appendChild(deleteBtn);
    newWidget.appendChild(widgetHeader);

    const widgetBody = document.createElement("div");
    widgetBody.classList.add("widget-body");
    newWidget.appendChild(widgetBody);
    canvas_scene.appendChild(newWidget);

    const resizer = document.createElement("div");
    resizer.classList.add("widget-resizer");
    newWidget.appendChild(resizer);

    let myChart = echarts.init(widgetBody);
    const widgetData = { node: newWidget, chart: myChart };
    chartsList.push(widgetData);

    setTimeout(() => { myChart.resize(); }, 0);

    function loadDemoData() {
         myChart.setOption({
            xAxis: { type: 'category', data: ['Яблоки', 'Груши', 'Бананы'] },
            yAxis: { type: 'value' },
            series: [{ type: 'bar', data: [15, 20, 36] }]
        }, true);
    }

    loadDemoData();

    // Вешаем стандартные обработчики клика, ресайза и таскания (оставляем как было)
    newWidget.addEventListener("mousedown", function() {
        document.querySelectorAll(".chart-widget").forEach(w => w.classList.remove("active-widget"));
        newWidget.classList.add("active-widget");
        activeWidgetData = widgetData;
        updatePropertyPanel();
    });

    resizer.addEventListener("mousedown", function(e) {
        e.preventDefault(); e.stopPropagation(); 
        let startX = e.clientX;
        let startWidth = newWidget.offsetWidth;
        let startHeight = newWidget.offsetHeight;
        const aspectRatio = startWidth / startHeight;
        function onMouseMove(moveEvent) {
            const deltaX = (moveEvent.clientX - startX) / currentScale;
            let newWidth = startWidth + deltaX;
            if (newWidth < 200) newWidth = 200;
            if (newWidth > 1200) newWidth = 1200;
            let newHeight = newWidth / aspectRatio;
            newWidget.style.width = newWidth + "px";
            newWidget.style.height = newHeight + "px";
            myChart.resize();
        }
         function onMouseUp() {
            document.removeEventListener("mousemove", onMouseMove); 
            document.removeEventListener("mouseup", onMouseUp);

            
            // Фиксируем новые координаты карточки после переноса по холсту!
            saveCanvasState(); 
        }
        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
    });

    deleteBtn.addEventListener("click", function(e) {
        e.stopPropagation(); if (myChart) myChart.dispose(); newWidget.remove();
        const index = chartsList.findIndex(item => item.node === newWidget);
        if (index !== -1) chartsList.splice(index, 1);
        if (activeWidgetData && activeWidgetData.node === newWidget) { activeWidgetData = null; updatePropertyPanel(); }
    });

    widgetHeader.addEventListener("mousedown", function(e) {
        e.preventDefault(); 
        let startX = e.clientX; let startY = e.clientY;
        let startLeft = parseFloat(newWidget.style.left); let startTop = parseFloat(newWidget.style.top);
        function onMouseMove(moveEvent) {
            const deltaX = (moveEvent.clientX - startX) / currentScale;
            const deltaY = (moveEvent.clientY - startY) / currentScale;
            newWidget.style.left = (startLeft + deltaX) + "px"; newWidget.style.top = (startTop + deltaY) + "px";
        }
        function onMouseUp() {
            document.removeEventListener("mousemove", onMouseMove); document.removeEventListener("mouseup", onMouseUp);
        }
        document.addEventListener("mousemove", onMouseMove); document.addEventListener("mouseup", onMouseUp);
    });
    widgetHeader.ondragstart = function() { return false; };


    // --- ВАЖНАЯ РАЗВИЛКА ИСТОЧНИКА ДАННЫХ (ОБНОВЛЕННАЯ ЛОГИКА) ---
    const droppedFiles = event.dataTransfer.files;
    
    // Считываем маркер, который мы только что настроили в dragstart
    const dragType = event.dataTransfer.getData("text/plain");

    if (droppedFiles && droppedFiles.length > 0) {
        // СЛУЧАЙ А: Пользователь сбросил файл напрямую с компьютера 
        const file = droppedFiles[0];
        if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
            parseAndLoadExcel(file, myChart, headerTitle, newWidget);
        } else {
            alert("Пожалуйста, сбрасывайте только файлы Excel (.xlsx, .xls)");
            loadDemoData();
        }
    } 
    // НОВАЯ ВЕТКА: Если перетащили именно кнопку SQL
    // ИЗМЕНЕНИЕ: Исправленная ветка для SQL-виджета
        else if (dragType === "sql-chart-trigger") {
        // Ставим временный заголовок карточки
        headerTitle.innerText = "Выбор таблицы SQL";

        if (myChart) {
            myChart.dispose(); 
        }
        widgetBody.innerHTML = ""; 

        // 1. Запрашиваем список всех доступных таблиц из базы данных SQLite
        fetch("http://127.0.0.1:8000/api/get-tables")
            .then(response => {
                if (!response.ok) throw new Error("Ошибка бэкенда при получении списка таблиц");
                return response.json();
            })
            .then(data => {
                if (!data.tables || data.tables.length === 0) {
                    widgetBody.innerHTML = "<p style='padding:20px; color:#999; font-size:13px;'>В локальной БД нет таблиц</p>";
                    return;
                }

                // 2. Создаем контейнер для меню выбора прямо внутри виджета
                const menuContainer = document.createElement("div");
                menuContainer.style.cssText = "display:flex; flex-direction:column; gap:10px; padding:20px; justify-content:center; height:100%; box-sizing:border-box;";

                const selectLabel = document.createElement("label");
                selectLabel.innerText = "Выберите таблицу для анализа:";
                selectLabel.style.fontSize = "13px";
                selectLabel.style.color = "#333";

                const tableSelect = document.createElement("select");
                tableSelect.style.cssText = "padding:8px; border-radius:4px; border:1px solid #ccc; font-size:14px; background:#fff; cursor:pointer; width: 100%;";
                tableSelect.addEventListener("mousedown", function(e) { e.stopPropagation(); });

                data.tables.forEach(tableName => {
                    const option = new Option(tableName, tableName);
                    tableSelect.add(option);
                });

                const buildBtn = document.createElement("button");
                buildBtn.innerText = "Построить график";
                buildBtn.style.cssText = "padding:8px; background-color:#5470c6; color:white; border:none; border-radius:4px; cursor:pointer; font-weight:bold;";
                buildBtn.addEventListener("mousedown", function(e) { e.stopPropagation(); });

                menuContainer.appendChild(selectLabel);
                menuContainer.appendChild(tableSelect);
                menuContainer.appendChild(buildBtn);
                widgetBody.appendChild(menuContainer);

                // ТОЧКА СХРАНЕНИЯ №1: Сохраняем холст, как только SQL виджет упал на поле в режиме выбора меню
                saveCanvasState(); // <-- СЮДА ДОБАВИЛИ АВТОСОХРАНЕНИЕ

                // 3. ОБРАБОТЧИК КЛИКА ПО КНОПКЕ "ПОСТРОИТЬ ГРАФИК"
                buildBtn.addEventListener("click", function() {
                    const selectedTable = tableSelect.value;
                    headerTitle.innerText = "Таблица: " + selectedTable;
                    
                    menuContainer.remove();

                    myChart = echarts.init(widgetBody);
                    widgetData.chart = myChart; 

                    const baseApiUrl = "http" + "://" + "127.0.0.1:8000" + "/api/chart-data";
                    
                    fetch(baseApiUrl + "?table_name=" + selectedTable)
                        .then(res => {
                            if (!res.ok) throw new Error("Ошибка получения структуры данных таблицы");
                            return res.json();
                        })
                        .then(chartData => {
                            const currentOpt = myChart.getOption() || {};
                            let currentColor = "#5470c6";
                            let currentType = "bar";

                            if (currentOpt.series && currentOpt.series[0]) {
                                currentType = currentOpt.series[0].type || "bar";
                                if (currentOpt.series[0].itemStyle?.color) {
                                    currentColor = currentOpt.series[0].itemStyle.color;
                                }
                            }

                            myChart.setOption({
                                xAxis: { 
                                    type: 'category', 
                                    data: chartData.categories,
                                    axisLabel: { interval: 0, rotate: 30 }
                                },
                                yAxis: { type: 'value' },
                                series: [{ type: currentType, data: chartData.values, itemStyle: { color: currentColor } }]
                            }, true);

                            newWidget.dataset.tableName = selectedTable;
                            
                            if (activeWidgetData && activeWidgetData.node === newWidget) {
                                updatePropertyPanel();
                            }
                            
                            // ТВОЯ ТОЧКА СОХРАНЕНИЯ: Тут всё было прописано идеально!
                            saveCanvasState();  
                        })
                        .catch(err => {
                            console.error(err);
                            headerTitle.innerText = "Ошибка загрузки данных";
                        });
                });
            })
            .catch(error => {
                console.error("Ошибка SQL:", error);
                headerTitle.innerText = "Ошибка подключения к СУБД";
            });
    }
    else {
        const fileInput = document.createElement("input");
        fileInput.type = "file";
        fileInput.accept = ".xlsx, .xls";
        fileInput.style.display = "none";
        
        fileInput.addEventListener("change", function(changeEvent) {
            const file = changeEvent.target.files[0];
            if (!file) {
                loadDemoData();
                return;
            }
            
            uploadAndLoadServerExcel(file, myChart, headerTitle, newWidget);
           
        });
        
        fileInput.click();
    }
}); // Конец оригинального обработчика drop

// // 1. Кликнули кнопкой мыши по холсту
// canvasWindow.addEventListener("mousedown", function(event) {
//     // Проверяем нажатие строго колесика мыши (event.button === 1)
//     if (event.button === 1) {
//         event.preventDefault(); // Запрещаем стандартный скролл браузера
//         isPanning = true;
        
//         // Меняем курсор мыши всего окна просмотра на руку захвата (как в Figma)
//         canvasWindow.style.cursor = "grabbing";

//         // Фиксируем стартовую точку клика на экране
//         panStartX = event.clientX;
//         panStartY = event.clientY;

//         // Запоминаем, где стояла сетка до начала сдвига
//         sceneOffsetX = parseFloat(canvas_scene.style.left) || 0;
//         sceneOffsetY = parseFloat(canvas_scene.style.top) || 0;
//     }
// });

// // 2. Двигаем мышь по всему экрану (document) с защитой от вылета за края
// // 2. Двигаем мышь по всему экрану (document) с жесткой привязкой к рамкам canvas
// document.addEventListener("mousemove", function(event) {
//     if (!isPanning) return; // Если колесико не зажато — ничего не делаем

//     // Вычисляем разницу: на сколько пикселей курсор ушел от стартовой точки
//     const deltaX = event.clientX - panStartX;
//     const deltaY = event.clientY - panStartY;

//     // Рассчитываем новые координаты, куда сцена хочет переместиться
//     let newLeft = sceneOffsetX + deltaX;
//     let newTop = sceneOffsetY + deltaY;

//     // Получаем реальные размеры окна просмотра (.canvas)
//     const windowWidth = canvasWindow.offsetWidth;
//     const windowHeight = canvasWindow.offsetHeight;

//     // Считаем визуальную ширину и высоту сетки с учетом текущего масштаба зума
//     // Например, если сцена 5000px, а scale = 0.5, то на экране она занимает 2500px
//     const visibleWidth = 5000 * currentScale;
//     const visibleHeight = 5000 * currentScale;

//     // --- ЖЕСТКИЕ ОГРАНИЧЕНИЯ: Сетка не может быть меньше окна просмотра и оголять его ---
    
//     // Ограничение слева/справа: левый край не может уйти правее нуля (newLeft > 0)
//     if (newLeft > 0) newLeft = 0;
//     // Правый край сетки не может уйти левее правого края экрана canvas
//     if (newLeft < windowWidth - visibleWidth) newLeft = windowWidth - visibleWidth;

//     // Ограничение сверху/снизу: верхний край не может уйти ниже нуля (newTop > 0)
//     if (newTop > 0) newTop = 0;
//     // Нижний край сетки не может уйти выше нижнего края экрана canvas
//     if (newTop < windowHeight - visibleHeight) newTop = windowHeight - visibleHeight;

//     // Применяем проверенные координаты к сетке canvas-scene
//     canvas_scene.style.left = newLeft + "px";
//     canvas_scene.style.top = newTop + "px";
// });


// // 3. Отпустили кнопку мыши в любой точке экрана
// document.addEventListener("mouseup", function(event) {
//     if (event.button === 1 && isPanning) {
//         isPanning = false;
//         canvasWindow.style.cursor = "default"; // Возвращаем обычную стрелку курсора
//     saveCanvasState();
//     }
// });

// // Защита: отключаем контекстное меню, если пользователь случайно нажал правую кнопку во время сдвига
// canvasWindow.addEventListener("contextmenu", function(e) {
//     if (isPanning) e.preventDefault();
// });

// ВСПОМОГАТЕЛЬНАЯ ФУНКЦИЯ ДЛЯ НАКАТЫВАНИЯ ЦВЕТА И СТИЛЯ ГРАФИКА ИЗ ПАНЕЛИ СВОЙСТВ
function applySavedStyles(chartInstance, style) {
    if (!chartInstance || !style) return;
    
    const activeColor = style.color || "#5470c6";
    let eChartsColorConfig = activeColor;
    let borderColorConfig = "transparent";
    let borderWidthConfig = 0;

    if (style.columnStyle === "outline") {
        eChartsColorConfig = "transparent";
        borderColorConfig = activeColor;
        borderWidthConfig = 2;
    } 
    else if (style.columnStyle === "pattern") {
        const patternCanvas = document.createElement('canvas');
        const patternContext = patternCanvas.getContext('2d');
        patternCanvas.width = 1;
        patternCanvas.height = 6;
        patternContext.fillStyle = activeColor;
        patternContext.fillRect(0, 0, 1, 2);
        eChartsColorConfig = { image: patternCanvas, repeat: 'repeat' };
    }

    const seriesConfig = {
        type: style.chartType,
        barWidth: style.barWidth
    };

    if (style.chartType !== "pie") {
        seriesConfig.color = eChartsColorConfig;
        seriesConfig.itemStyle = { 
            color: eChartsColorConfig,
            borderColor: borderColorConfig,
            borderWidth: borderWidthConfig,
            borderType: "solid"
        };
    } else {
        // === ЛОГИКА ВОССТАНОВЛЕНИЯ ДЛЯ КРУГА ===
        seriesConfig.color = null;
        seriesConfig.itemStyle = {};
        seriesConfig.label = {
            fontWeight: style.fontWeight === "bold" ? "bold" : "normal",
            fontStyle: style.fontStyle === "italic" ? "italic" : "normal"
        };
        // Восстанавливаем Кольцо и Розу
        seriesConfig.radius = style.isDoughnut ? ['40%', '70%'] : '70%';
        seriesConfig.roseType = style.isRose ? 'radius' : false;
    }

    chartInstance.setOption({
        color: (style.chartType === "pie" && style.pieColorPalette) ? style.pieColorPalette : undefined,
        grid: { 
            show: style.chartType !== "pie", 
            backgroundColor: style.gridBg 
        },
        xAxis: { 
            axisLabel: { fontStyle: style.fontStyle, fontWeight: style.fontWeight } 
        },
        yAxis: { 
            axisLabel: { fontStyle: style.fontStyle, fontWeight: style.fontWeight },
            splitLine: { show: style.showGrid }
        },
        series: [seriesConfig]
    });
}

// ЧАСТЬ 2: КАРКАС ВОССТАНОВЛЕНИЯ ХОЛСТА И ВИДЖЕТОВ
function loadCanvasState() {
    const savedData = localStorage.getItem("analytics_canvas_session");
    if (!savedData) return; 

    try {
        const sessionState = JSON.parse(savedData);

        // Восстанавливаем координаты сдвига бесконечной сетки, если они были
        sceneOffsetX = sessionState.canvasPanX || 0;
        sceneOffsetY = sessionState.canvasPanY || 0;
        canvas_scene.style.left = sceneOffsetX + "px";
        canvas_scene.style.top = sceneOffsetY + "px";

        // 1. Восстанавливаем сохраненную структуру листов в память
        if (sessionState.sheets && sessionState.sheets.length > 0) {
            sheetsList = sessionState.sheets;
            currentSheetId = sessionState.currentSheetId || sheetsList[0].id;
        } else {
            return; 
        }

        // Отрисовываем вкладки листов снизу экрана
        renderSheetsBar();

        // 2. Находим виджеты активного листа и отправляем их на отрисовку
        const activeSheet = sheetsList.find(s => s.id === currentSheetId);
        if (activeSheet && activeSheet.widgets) {
            renderWidgetsFromConfigList(activeSheet.widgets);
        }

    } catch (error) {
        console.error("Ошибка структуры восстановления:", error);
    }
}

// АВТОМАТИЧЕСКИЙ ЗАПУСК ВСЕЙ СИСТЕМЫ ПРИ СТАРТЕ СТРАНИЦЫ
document.addEventListener("DOMContentLoaded", loadCanvasState);

// ЧАСТЬ 3: ЖИВАЯ ЗАГРУЗКА ДАННЫХ ОТ БЭКЕНДА ДЛЯ ВОССТАНОВЛЕННЫХ ГРАФИКОВ
function restoreWidgetDataLive(widgetConfig, newWidget, widgetBody, headerTitle, widgetData) {
    let myChart = null;

    widgetBody.style.width = "100%";
    widgetBody.style.height = "calc(100% - 40px)"; 
    widgetBody.style.boxSizing = "border-box";

    // Считываем, какой тип графика был сохранен в памяти (по умолчанию 'bar')
    const savedChartType = (widgetConfig.chartStyle && widgetConfig.chartStyle.chartType) || "bar";

    // СЦЕНАРИЙ 1: Восстанавливаем график серверного Excel
    if (widgetConfig.sourceType === "excel") {
        headerTitle.innerText = "Обновление Excel...";
        newWidget.dataset.excelFilename = widgetConfig.excelFilename;

        const excelLiveUrl = "http" + "://" + "127.0.0.1:8000" + "/api/get-excel-data?filename=" + encodeURIComponent(widgetConfig.excelFilename);
        
        fetch(excelLiveUrl)
            .then(res => {
                if (!res.ok) throw new Error("Файл не найден на бэкенде");
                return res.json();
            })
            .then(data => {
                headerTitle.innerText = widgetConfig.title; 
                
                myChart = echarts.init(widgetBody);
widgetData.chart = myChart; 

if (savedChartType === "pie") {
    // Мапим категории и значения в объекты для круговой диаграммы
    const pieData = data.categories.map((cat, idx) => ({
        name: cat,
        value: data.values[idx]
    }));
    
    myChart.setOption({
        xAxis: { show: false },
        yAxis: { show: false },
        legend: { show: false },
        series: [{ 
            type: 'pie', 
            radius: '70%', 
            data: pieData 
        }]
    }, true);
} else {
    // Оставляем стандартную логику для bar / line
    myChart.setOption({
        xAxis: { type: 'category', data: data.categories, axisLabel: { interval: 0, rotate: 30 } },
        yAxis: { type: 'value' },
        series: [{ type: savedChartType, data: data.values }]
    }, true);
                }

                if (widgetConfig.chartStyle) {
                    applySavedStyles(myChart, widgetConfig.chartStyle);
                }
                
                myChart.resize();
                setTimeout(() => { if (myChart) myChart.resize(); }, 50);
            })
            .catch(err => {
                console.error(err);
                headerTitle.innerText = "Ошибка файла Excel";
            });
    } 
    // СЦЕНАРИЙ 2: Восстанавливаем построенный график SQL
    else if (widgetConfig.sourceType === "sql") {
        headerTitle.innerText = "Обновление SQL...";
        newWidget.dataset.tableName = widgetConfig.tableName;

        const baseSqlApiUrl = "http" + "://" + "127.0.0.1:8000" + "/api/chart-data";
        const sqlLiveUrl = baseSqlApiUrl + "?table_name=" + encodeURIComponent(widgetConfig.tableName);

        fetch(sqlLiveUrl)
            .then(res => {
                if (!res.ok) throw new Error("Ошибка чтения таблицы бэкендом");
                return res.json();
            })
            .then(data => {
                headerTitle.innerText = widgetConfig.title; 
                
               myChart = echarts.init(widgetBody);
widgetData.chart = myChart; 

if (savedChartType === "pie") {
    // Мапим категории и значения в объекты для круговой диаграммы
    const pieData = data.categories.map((cat, idx) => ({
        name: cat,
        value: data.values[idx]
    }));
    
    myChart.setOption({
        xAxis: { show: false },
        yAxis: { show: false },
        legend: { show: false },
        series: [{ 
            type: 'pie', 
            radius: '70%', 
            data: pieData 
        }]
    }, true);
} else {
    // Оставляем стандартную логику для bar / line
    myChart.setOption({
        xAxis: { type: 'category', data: data.categories, axisLabel: { interval: 0, rotate: 30 } },
        yAxis: { type: 'value' },
        series: [{ type: savedChartType, data: data.values }]
    }, true);
                }

                if (widgetConfig.chartStyle) {
                    applySavedStyles(myChart, widgetConfig.chartStyle);
                }
                
                myChart.resize();
                setTimeout(() => { if (myChart) myChart.resize(); }, 50);
            })
            .catch(err => {
                console.error("Ошибка восстановления SQL:", err);
                headerTitle.innerText = "Ошибка таблицы SQL";
            });
    }
    // СЦЕНАРИЙ 3: Если виджет SQL сохранили в состоянии открытого меню
    else if (widgetConfig.sourceType === "sql-menu") {
        headerTitle.innerText = "Выбор таблицы SQL";
        widgetBody.innerHTML = "<p style='padding:20px; color:#999; font-size:13px; text-align:center;'>Перетащите виджет SQL заново для выбора таблицы</p>";
    }
}

// ФУНКЦИЯ ДЛЯ СБОРА ДАННЫХ И ЗАПИСИ ВСЕГО ХОЛСТА В LOCALSTORAGE
function saveCanvasState() {
    // 1. Сначала собираем слепок виджетов, которые СЕЙЧАС находятся на экране
    const activeWidgetsManifest = chartsList.map(item => {
        const node = item.node;
        const chart = item.chart;
        
        let currentOption = null;
        if (chart && typeof chart.getOption === "function") {
            currentOption = chart.getOption();
        }

        const widgetManifest = {
            id: node.id,
            left: node.style.left,
            top: node.style.top,
            width: node.style.width || "320px",
            height: node.style.height || "240px",
            title: node.querySelector(".widget-header span").innerText,
            sourceType: node.dataset.tableName ? "sql" : (node.dataset.excelFilename ? "excel" : "sql-menu"),
            tableName: node.dataset.tableName || null,
            excelFilename: node.dataset.excelFilename || null,
            chartStyle: null
        };

        if (currentOption) {
            let detectedStyle = "default";
            const seriesObj = currentOption.series ? (Array.isArray(currentOption.series) ? currentOption.series[0] : currentOption.series) : {};
            let rawColor = seriesObj.itemStyle?.color || seriesObj.color || "#5470c6";
            
            if (rawColor === "transparent" || typeof rawColor === "object") {
                rawColor = seriesObj.itemStyle?.borderColor || "#5470c6";
            }

            if (seriesObj.itemStyle?.color?.image || seriesObj.color?.image) {
                detectedStyle = "pattern";
            } else if (seriesObj.itemStyle?.borderWidth > 0 && (seriesObj.color === "transparent" || seriesObj.itemStyle?.color === "transparent")) {
                detectedStyle = "outline";
            }

            const activeSer = Array.isArray(currentOption.series) ? currentOption.series[0] : currentOption.series;
            const activeGrid = Array.isArray(currentOption.grid) ? currentOption.grid[0] : currentOption.grid;
            const activeY = Array.isArray(currentOption.yAxis) ? currentOption.yAxis[0] : currentOption.yAxis;
            const activeX = Array.isArray(currentOption.xAxis) ? currentOption.xAxis[0] : currentOption.xAxis;

            const isPie = activeSer && activeSer.type === "pie";
            let savedFontStyle = "normal";
            let savedFontWeight = "normal";

            if (isPie) {
                savedFontStyle = activeSer.label?.fontStyle || "normal";
                savedFontWeight = activeSer.label?.fontWeight || "normal";
            } else {
                savedFontStyle = activeX?.axisLabel?.fontStyle || "normal";
                savedFontWeight = activeX?.axisLabel?.fontWeight || "normal";
            }

            // Формируем конфиг стилей
            widgetManifest.chartStyle = {
                chartType: (activeSer && activeSer.type) ? activeSer.type : "bar",
                color: rawColor, 
                columnStyle: detectedStyle,
                barWidth: (activeSer && activeSer.barWidth) || "50%",
                gridBg: (activeGrid && activeGrid.backgroundColor) || "#ffffff",
                showGrid: activeY && activeY.splitLine?.show !== false,
                fontStyle: savedFontStyle,
                fontWeight: savedFontWeight,
                
                // === НОВЫЕ СВОЙСТВА КРУГА ДЛЯ КОРРЕКТНОГО СОХРАНЕНИЯ ===
                isDoughnut: !!(activeSer && activeSer.radius && Array.isArray(activeSer.radius)),
                isRose: !!(activeSer && activeSer.roseType === "radius"),
                pieColorPalette: currentOption.color || null
            };
        }
        return widgetManifest;
    });

    const currentSheet = sheetsList.find(s => s.id === currentSheetId);
    if (currentSheet) {
        currentSheet.widgets = activeWidgetsManifest;
    }

    const sessionState = {
        currentSheetId: currentSheetId,
        sheets: sheetsList
    };

    localStorage.setItem("analytics_canvas_session", JSON.stringify(sessionState));
}
function renderSheetsBar() {
    // Ищем или создаем панель листов внизу canvas-окна
    let sheetsBar = document.querySelector(".sheets-bar");
    if (!sheetsBar) {
        sheetsBar = document.createElement("div");
        sheetsBar.classList.add("sheets-bar");
        canvasWindow.appendChild(sheetsBar);
    }
    
    // Очищаем старые вкладки перед перерисовкой
    sheetsBar.innerHTML = "";

    // 1. Генерируем вкладки для каждого листа
    sheetsList.forEach(sheet => {
        const tab = document.createElement("div");
        tab.classList.add("sheet-tab");
        if (sheet.id === currentSheetId) {
            tab.classList.add("active-sheet");
        }
        
        // Название вкладки
        const nameSpan = document.createElement("span");
        nameSpan.innerText = sheet.name;
        tab.appendChild(nameSpan);

        // Кнопка-крестик для удаления (как в браузере)
        const closeBtn = document.createElement("span");
        closeBtn.classList.add("sheet-close-btn");
        closeBtn.innerHTML = "&#10006;"; // Юникод крестик
        
        // Обработчик удаления листа
        closeBtn.addEventListener("click", function(e) {
            e.stopPropagation(); // Чтобы не срабатывал клик по самой вкладке
            if (sheetsList.length <= 1) {
                alert("Нельзя удалить единственный лист!");
                return;
            }
            if (confirm(`Удалить "${sheet.name}" со всеми графиками?`)) {
                removeSheetLive(sheet.id);
            }
        });
        
        tab.appendChild(closeBtn);

        // Клик по вкладке — переключение листа
        tab.addEventListener("click", function() {
            if (sheet.id !== currentSheetId) {
                switchSheetLive(sheet.id);
            }
        });

        sheetsBar.appendChild(tab);
    });

    // 2. Кнопка «Плюс» для добавления нового листа
    const addBtn = document.createElement("div");
    addBtn.classList.add("add-sheet-btn");
    addBtn.innerHTML = "&#43;"; // Юникод плюс
    addBtn.title = "Создать новый лист";
    
    addBtn.addEventListener("click", function() {
        createNewSheetLive();
    });
    
    sheetsBar.appendChild(addBtn);
}
// 1. Создание нового чистого листа
function createNewSheetLive() {
    const newId = "sheet-" + Date.now();
    const sheetNumber = sheetsList.length + 1;
    
    const newSheet = {
        id: newId,
        name: "Лист " + sheetNumber,
        widgets: [] // Изначально пустой холст без графиков
    };
    
    sheetsList.push(newSheet);
    switchSheetLive(newId); // Мгновенно открываем созданный лист
}

// 2. Переключение между листами (с полной очисткой холста)
function switchSheetLive(sheetId) {
    // ТУТ КРИТИЧЕСКОЕ ИСПРАВЛЕНИЕ БАГА: 
    // Сначала ПРИНУДИТЕЛЬНО сохраняем текущий тип графика с экрана в память листов!
    saveCanvasState();

    // Перед очисткой холста удаляем старые графики ECharts из памяти
    chartsList.forEach(item => {
        if (item.chart && typeof item.chart.dispose === "function") {
            item.chart.dispose();
        }
    });
    
    // Сбрасываем массивы активных виджетов в оперативной памяти JS
    chartsList.length = 0;
    activeWidgetData = null;
    
    // Физически удаляем HTML-карточки старого листа со сцены
    const oldWidgets = canvas_scene.querySelectorAll(".chart-widget");
    oldWidgets.forEach(w => w.remove());
    
    // Переключаем ID текущего активного листа
    currentSheetId = sheetId;
    
    // Обновляем правую панель (показываем заглушку)
    updatePropertyPanel();
    
    // Перерисовываем вкладки снизу
    renderSheetsBar();
    
    // Находим виджеты открываемого листа в sheetsList и отрисовываем их на экране
    const activeSheet = sheetsList.find(s => s.id === sheetId);
    if (activeSheet && activeSheet.widgets) {
        renderWidgetsFromConfigList(activeSheet.widgets);
    }

    // Финально фиксируем в LocalStorage, что мы открыли новый лист
    localStorage.setItem("analytics_canvas_session", JSON.stringify({ currentSheetId: currentSheetId, sheets: sheetsList }));
}

// 3. Удаление листа со всеми его потрохами
function removeSheetLive(sheetId) {
    const targetIdx = sheetsList.findIndex(s => s.id === sheetId);
    if (targetIdx === -1) return;
    
    sheetsList.splice(targetIdx, 1);
    
    // Если удалили лист, на котором стояли прямо сейчас — перекидываем пользователя на первый доступный
    if (currentSheetId === sheetId) {
        currentSheetId = sheetsList[0].id;
    }
    
    switchSheetLive(currentSheetId);
}

// 4. ЖЕЛЕЗОБЕТОННЫЙ СТАРТ: Авто-инициализация первого листа, если память пуста
function initSheetsOnStart() {
    // Временная проверка: если localStorage пустой, создаем Лист 1 по умолчанию
    if (sheetsList.length === 0) {
        const defaultId = "sheet-default";
        sheetsList.push({
            id: defaultId,
            name: "Лист 1",
            widgets: []
        });
        currentSheetId = defaultId;
    }
    
    // Вызываем отрисовку панели вкладок на экране
    renderSheetsBar();
}

// Запускаем инициализацию вкладок при загрузке скрипта
initSheetsOnStart()

function renderWidgetsFromConfigList(widgetsArray) {
    if (!widgetsArray || !Array.isArray(widgetsArray)) return;

    widgetsArray.forEach(widgetConfig => {
        const newWidget = document.createElement("div");
        newWidget.classList.add("chart-widget");
        newWidget.id = widgetConfig.id;
        newWidget.style.position = "absolute";
        newWidget.style.left = widgetConfig.left;
        newWidget.style.top = widgetConfig.top;
        newWidget.style.width = widgetConfig.width;
        newWidget.style.height = widgetConfig.height;

        const widgetHeader = document.createElement("div");
        widgetHeader.classList.add("widget-header");
        
        const headerTitle = document.createElement("span");
        headerTitle.innerText = widgetConfig.title; 
        headerTitle.contentEditable = "true";
        headerTitle.addEventListener("mousedown", function(e) { e.stopPropagation(); });
        widgetHeader.appendChild(headerTitle);

        const deleteBtn = document.createElement("span");
        deleteBtn.classList.add("widget-delete-btn");
        deleteBtn.innerHTML = "✖"; 
        widgetHeader.appendChild(deleteBtn);
        newWidget.appendChild(widgetHeader);

        const widgetBody = document.createElement("div");
        widgetBody.classList.add("widget-body");
        newWidget.appendChild(widgetBody);
        canvas_scene.appendChild(newWidget);

        const resizer = document.createElement("div");
        resizer.classList.add("widget-resizer");
        newWidget.appendChild(resizer);

        let myChart = null;
        const widgetData = { node: newWidget, chart: null };
        chartsList.push(widgetData);

        // Перемещение карточки
        widgetHeader.addEventListener("mousedown", function(e) {
            e.preventDefault(); 
            let startX = e.clientX; let startY = e.clientY;
            let startLeft = parseFloat(newWidget.style.left); let startTop = parseFloat(newWidget.style.top);
            function onMouseMove(mEvent) {
                const dX = (mEvent.clientX - startX) / currentScale; const dY = (mEvent.clientY - startY) / currentScale;
                newWidget.style.left = (startLeft + dX) + "px"; newWidget.style.top = (startTop + dY) + "px";
            }
            function onMouseUp() { 
                document.removeEventListener("mousemove", onMouseMove); document.removeEventListener("mouseup", onMouseUp); 
                saveCanvasState();
            }
            document.addEventListener("mousemove", onMouseMove); document.addEventListener("mouseup", onMouseUp);
        });

        // Изменение размеров карточки
        resizer.addEventListener("mousedown", function(e) {
            e.preventDefault(); e.stopPropagation(); 
            let startX = e.clientX; 
            let startWidth = newWidget.offsetWidth; 
            let startHeight = newWidget.offsetHeight;
            const aspectRatio = startWidth / startHeight;

            function onMouseMove(moveEvent) {
                const deltaX = (moveEvent.clientX - startX) / currentScale;
                let newWidth = startWidth + deltaX;
                if (newWidth < 200) newWidth = 200;
                if (newWidth > 1200) newWidth = 1200;
                let newHeight = newWidth / aspectRatio;
                newWidget.style.width = newWidth + "px";
                newWidget.style.height = newHeight + "px";
                if (widgetData.chart) widgetData.chart.resize();
            }
            function onMouseUp() { 
                document.removeEventListener("mousemove", onMouseMove); document.removeEventListener("mouseup", onMouseUp); 
                saveCanvasState();
            }
            document.addEventListener("mousemove", onMouseMove); document.addEventListener("mouseup", onMouseUp);
        });

        // Активация панели свойств
        newWidget.addEventListener("mousedown", function() {
            document.querySelectorAll(".chart-widget").forEach(w => w.classList.remove("active-widget"));
            newWidget.classList.add("active-widget");
            activeWidgetData = widgetData;
            updatePropertyPanel();
        });

        // Удаление виджета
        deleteBtn.addEventListener("click", function(e) {
            e.stopPropagation(); if (widgetData.chart) widgetData.chart.dispose(); newWidget.remove();
            const idx = chartsList.findIndex(item => item.node === newWidget);
            if (idx !== -1) chartsList.splice(idx, 1);
            if (activeWidgetData && activeWidgetData.node === newWidget) { activeWidgetData = null; updatePropertyPanel(); }
            saveCanvasState();
        });

        // Запуск живой загрузки данных от бэкенда
        restoreWidgetDataLive(widgetConfig, newWidget, widgetBody, headerTitle, widgetData);
    });
}