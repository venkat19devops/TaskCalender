import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Calendar, Search, X, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  isSameDay, format, isWithinInterval, addMonths, subMonths, getDay,
  addDays, differenceInCalendarDays, startOfDay, endOfDay
} from 'date-fns';
import './App.css';

// --- Types ---
type TaskCategory = 'To Do' | 'In Progress' | 'Review' | 'Completed';

interface Task {
  id: string;
  name: string;
  startDate: Date;
  endDate: Date;
  category: TaskCategory;
}

interface DragSelection {
  startDate: Date | null;
  endDate: Date | null;
  isSelecting: boolean;
}

interface ResizingTask {
  task: Task;
  edge: 'start' | 'end';
}

interface TaskSegment {
  row: number;
  colStart: number;
  colEnd: number;
  width: number;
  left: number;
  isFirstRow: boolean;
  isLastRow: boolean;
}

// --- Constants & Utilities ---

const CategoryColors: Record<TaskCategory, string> = {
  'To Do': 'task-todo',
  'In Progress': 'task-inprogress',
  'Review': 'task-review',
  'Completed': 'task-completed',
};

const WeekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const getCalendarDays = (date: Date) => {
  const start = startOfWeek(startOfMonth(date), { weekStartsOn: 0 });
  const end = endOfWeek(endOfMonth(date), { weekStartsOn: 0 });
  return eachDayOfInterval({ start, end });
};

// --- Main Component ---

const App = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [dragSelection, setDragSelection] = useState<DragSelection>({ 
    startDate: null, 
    endDate: null, 
    isSelecting: false 
  });
  const [showModal, setShowModal] = useState(false);
  const [newTaskName, setNewTaskName] = useState('');
  const [newTaskCategory, setNewTaskCategory] = useState<TaskCategory>('To Do');
  const [draggingTask, setDraggingTask] = useState<Task | null>(null);
  const [resizingTask, setResizingTask] = useState<ResizingTask | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilters, setCategoryFilters] = useState<TaskCategory[]>([]);
  const [timeFilter, setTimeFilter] = useState<string | null>(null);

  const calendarRef = useRef<HTMLDivElement>(null);

  const days = getCalendarDays(currentDate);
  const monthYearDisplay = format(currentDate, 'MMMM yyyy');

  useEffect(() => {
    const today = new Date();
    const mockTasks: Task[] = [
      { id: '1', name: 'Project Kickoff', startDate: addDays(today, -3), endDate: addDays(today, 1), category: 'In Progress' },
      { id: '2', name: 'Design Review', startDate: addDays(today, 5), endDate: addDays(today, 5), category: 'Review' },
      { id: '3', name: 'Client Demo Prep', startDate: addDays(today, 10), endDate: addDays(today, 15), category: 'To Do' },
      { id: '4', name: 'Final Testing', startDate: addDays(today, 13), endDate: addDays(today, 20), category: 'Completed' },
    ];
    setTasks(mockTasks);
  }, []);

  const filteredTasks = tasks.filter(task => {
    if (searchQuery && !task.name.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }

    if (categoryFilters.length > 0 && !categoryFilters.includes(task.category)) {
      return false;
    }

    if (timeFilter) {
      const today = startOfDay(new Date());
      let weeks = 0;
      if (timeFilter === '1week') weeks = 7;
      if (timeFilter === '2weeks') weeks = 14;
      if (timeFilter === '3weeks') weeks = 21;

      const filterEndDate = endOfDay(addDays(today, weeks - 1));

      if (task.startDate > filterEndDate) {
        return false;
      }
    }

    return true;
  });

  const getTaskPosition = useCallback((task: Task) => {
    const startIndex = days.findIndex(d => isSameDay(d, task.startDate));
    const endIndex = days.findIndex(d => isSameDay(d, task.endDate));

    if (startIndex === -1 || endIndex === -1) return null;

    const startRow = Math.floor(startIndex / 7);
    const endRow = Math.floor(endIndex / 7);
    const startCol = startIndex % 7;
    const endCol = endIndex % 7;

    return { startRow, endRow, startCol, endCol, startIndex, endIndex };
  }, [days]);

  const calculateTaskLayers = () => {
    const taskLayers: Record<string, number> = {};
    const dateOccupied: Record<string, number[]> = {};
    const maxLayersPerCell: Record<string, number> = {};

    const sortedTasks = [...filteredTasks].sort((a, b) =>
      differenceInCalendarDays(b.endDate, b.startDate) - differenceInCalendarDays(a.endDate, a.startDate)
    );

    sortedTasks.forEach(task => {
      const pos = getTaskPosition(task);
      if (!pos) return;

      let layer = 0;
      let foundLayer = false;

      while (!foundLayer) {
        let canUseLayer = true;

        for (let i = pos.startIndex; i <= pos.endIndex; i++) {
          const date = days[i];
          const dateKey = format(date, 'yyyy-MM-dd');

          if (!dateOccupied[dateKey]) dateOccupied[dateKey] = [];

          if (dateOccupied[dateKey].includes(layer)) {
            canUseLayer = false;
            break;
          }
        }

        if (canUseLayer) {
          for (let i = pos.startIndex; i <= pos.endIndex; i++) {
            const date = days[i];
            const dateKey = format(date, 'yyyy-MM-dd');

            if (!dateOccupied[dateKey]) dateOccupied[dateKey] = [];
            dateOccupied[dateKey].push(layer);

            maxLayersPerCell[dateKey] = Math.max(maxLayersPerCell[dateKey] || 0, layer + 1);
          }
          taskLayers[task.id] = layer;
          foundLayer = true;
        } else {
          layer++;
        }
      }
    });

    return { taskLayers, maxLayersPerCell };
  };

  const handleMouseDown = (date: Date) => {
    if (draggingTask || resizingTask) return;

    setDragSelection({
      startDate: date,
      endDate: date,
      isSelecting: true
    });
  };

  const handleMouseEnter = (date: Date) => {
    if (dragSelection.isSelecting && dragSelection.startDate) {
      setDragSelection(prev => ({ ...prev, endDate: date }));
    }
    if (resizingTask) {
      handleResize(date);
    }
  };

  const handleMouseUp = () => {
    if (dragSelection.isSelecting && dragSelection.startDate && dragSelection.endDate) {
      const { startDate, endDate } = dragSelection;

      if (differenceInCalendarDays(startDate, endDate) !== 0 || isSameDay(startDate, endDate)) {
        setShowModal(true);
      }
      setDragSelection(prev => ({ ...prev, isSelecting: false }));
    }

    if (draggingTask) {
      setDraggingTask(null);
    }

    if (resizingTask) {
      setResizingTask(null);
    }
  };

  const createTask = () => {
    if (!newTaskName.trim() || !dragSelection.startDate || !dragSelection.endDate) return;

    const start = dragSelection.startDate < dragSelection.endDate ? 
      startOfDay(dragSelection.startDate) : startOfDay(dragSelection.endDate);
    const end = dragSelection.startDate < dragSelection.endDate ? 
      endOfDay(dragSelection.endDate) : endOfDay(dragSelection.startDate);

    const newTask: Task = {
      id: Date.now().toString(),
      name: newTaskName,
      startDate: start,
      endDate: end,
      category: newTaskCategory
    };

    setTasks([...tasks, newTask]);
    setShowModal(false);
    setNewTaskName('');
    setNewTaskCategory('To Do');
    setDragSelection({ startDate: null, endDate: null, isSelecting: false });
  };

  const handleTaskDragStart = (task: Task, e: React.MouseEvent) => {
    e.stopPropagation();
    setDraggingTask(task);
  };

  const handleTaskDrop = (date: Date) => {
    if (!draggingTask) return;

    const durationDays = differenceInCalendarDays(draggingTask.endDate, draggingTask.startDate);
    const newStartDate = startOfDay(date);
    const newEndDate = endOfDay(addDays(newStartDate, durationDays));

    setTasks(tasks.map(t =>
      t.id === draggingTask.id ?
        { ...t, startDate: newStartDate, endDate: newEndDate } :
        t
    ));
  };

  const handleResizeStart = (task: Task, edge: 'start' | 'end', e: React.MouseEvent) => {
    e.stopPropagation();
    setResizingTask({ task, edge });
  };

  const handleResize = (date: Date) => {
    if (!resizingTask) return;

    const { task, edge } = resizingTask;

    if (edge === 'start') {
      const newStart = startOfDay(date);
      if (newStart <= task.endDate) {
        setTasks(tasks.map(t =>
          t.id === task.id ? { ...t, startDate: newStart } : t
        ));
      }
    } else {
      const newEnd = endOfDay(date);
      if (newEnd >= task.startDate) {
        setTasks(tasks.map(t =>
          t.id === task.id ? { ...t, endDate: newEnd } : t
        ));
      }
    }
  };

  const deleteTask = (taskId: string) => {
    setTasks(tasks.filter(t => t.id !== taskId));
  };

  const toggleCategoryFilter = (category: TaskCategory) => {
    setCategoryFilters(prev => 
      prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category]
    );
  };

  const isDateSelected = (date: Date) => {
    if (!dragSelection.startDate || !dragSelection.endDate) return false;

    const start = dragSelection.startDate < dragSelection.endDate ? 
      dragSelection.startDate : dragSelection.endDate;
    const end = dragSelection.startDate < dragSelection.endDate ? 
      dragSelection.endDate : dragSelection.startDate;

    return isWithinInterval(date, { start: startOfDay(start), end: endOfDay(end) });
  };

  const goToPreviousMonth = () => setCurrentDate(subMonths(currentDate, 1));
  const goToNextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  const goToToday = () => setCurrentDate(new Date());

  const { taskLayers, maxLayersPerCell } = calculateTaskLayers();
  const maxTasksInAnyCell = Math.max(...Object.values(maxLayersPerCell), 1);
  const baseCellHeight = 100;
  const taskHeight = Math.min(28, Math.max(16, (baseCellHeight - 30) / maxTasksInAnyCell));
  const cellHeight = Math.max(baseCellHeight, 40 + (maxTasksInAnyCell * (taskHeight + 2)));

  const renderTaskBar = (task: Task) => {
    const pos = getTaskPosition(task);
    if (!pos) return null;

    const { startRow, endRow, startCol, endCol } = pos;
    const isDragging = draggingTask?.id === task.id;
    const layer = taskLayers[task.id] || 0;

    const segments: TaskSegment[] = [];
    
    for (let row = startRow; row <= endRow; row++) {
      const isFirstRow = row === startRow;
      const isLastRow = row === endRow;
      const colStart = isFirstRow ? startCol : 0;
      const colEnd = isLastRow ? endCol : 6;

      const totalColsInRow = colEnd - colStart + 1;
      const width = (totalColsInRow / 7) * 100;
      const left = (colStart / 7) * 100;

      segments.push({
        row,
        colStart,
        colEnd,
        width,
        left,
        isFirstRow,
        isLastRow
      });
    }

    return segments.map((segment, segIndex) => (
      <div
        key={`${task.id}-${segIndex}`}
        className={`task-bar ${CategoryColors[task.category]} ${isDragging ? 'task-dragging' : ''}
          ${segment.isFirstRow && segment.isLastRow ? 'task-rounded' : ''}
          ${segment.isFirstRow && !segment.isLastRow ? 'task-rounded-left' : ''}
          ${segment.isLastRow && !segment.isFirstRow ? 'task-rounded-right' : ''}
        `}
        style={{
          top: `${segment.row * cellHeight + 150 + (layer * (taskHeight + 2))}px`,
          left: `${segment.left}%`,
          width: `${segment.width - 3}%`,
          height: `${taskHeight}px`,
          fontSize: `${Math.max(10, taskHeight - 8)}px`,
          padding: '0 0.5rem',
        }}
        onMouseDown={(e) => handleTaskDragStart(task, e)}
        title={`${task.name} (${format(task.startDate, 'MMM d')} - ${format(task.endDate, 'MMM d')})`}
      >
        {segment.isFirstRow && (
          <>
            <div
              className="task-resize-handle task-resize-left"
              onMouseDown={(e) => handleResizeStart(task, 'start', e)}
              style={{ width: '0.5rem', height: '100%' }}
            >
              <div style={{ position: 'absolute', left: '0', top: '50%', width: '0.5px', height: '0.5rem', transform: 'translateY(-50%)', backgroundColor: 'white' }}></div>
            </div>
            <span className="task-name">{task.name}</span>
          </>
        )}

        {segment.isLastRow && (
          <>
            <button
              onClick={(e) => {
                e.stopPropagation();
                deleteTask(task.id);
              }}
              className="task-delete-btn"
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                width: '1rem', height: '1rem', borderRadius: '0.125rem', marginLeft: '0.25rem'
              }}
            >
              <Trash2 size={12} style={{ color: 'white' }} />
            </button>

            <div
              className="task-resize-handle task-resize-right"
              onMouseDown={(e) => handleResizeStart(task, 'end', e)}
              style={{ width: '0.5rem', height: '100%' }}
            >
              <div style={{ position: 'absolute', right: '0', top: '50%', width: '0.5px', height: '0.5rem', transform: 'translateY(-50%)', backgroundColor: 'white' }}></div>
            </div>
          </>
        )}
      </div>
    ));
  };

  return (
    <div className="app-container">
      <div className="app-wrapper">
        <header className="header">
          <div className="header-left">
            <Calendar className="calendar-icon" />
            <h1 className="title">Task Planner</h1>
          </div>
          <div className="header-right">
            <button onClick={goToToday} className="today-btn">
              Today
            </button>
          </div>
        </header>

        <div className="main-grid">
          <aside className="filters-panel">
            <h2 className="text-xl font-bold text-gray-700 mb-4 border-b pb-2">Filters & Summary</h2>

            <div className="filter-section">
              <label className="filter-label">
                <Search className="search-icon" style={{ left: '0.75rem' }} /> Search Tasks
              </label>
              <div className="search-wrapper">
                <input
                  type="text"
                  placeholder="Search by name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="search-input"
                  style={{ paddingLeft: '2.5rem' }}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="search-clear-btn"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            <div className="filter-section">
              <h3 className="filter-label">Categories</h3>
              <div className="checkbox-group">
                {(['To Do', 'In Progress', 'Review', 'Completed'] as const).map(category => (
                  <label key={category} className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={categoryFilters.includes(category)}
                      onChange={() => toggleCategoryFilter(category)}
                      className="checkbox-input"
                    />
                    <span className="category-text">{category}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="filter-section">
              <h3 className="filter-label">Time Range</h3>
              <div className="checkbox-group">
                {[
                  { value: '1week', label: 'Tasks within 1 week' },
                  { value: '2weeks', label: 'Tasks within 2 weeks' },
                  { value: '3weeks', label: 'Tasks within 3 weeks' }
                ].map(option => (
                  <label key={option.value} className="checkbox-label">
                    <input
                      type="radio"
                      name="timeFilter"
                      checked={timeFilter === option.value}
                      onChange={() => setTimeFilter(option.value)}
                      className="radio-input"
                    />
                    {option.label}
                  </label>
                ))}
                <label className="checkbox-label">
                  <input
                    type="radio"
                    name="timeFilter"
                    checked={timeFilter === null}
                    onChange={() => setTimeFilter(null)}
                    className="radio-input"
                  />
                  All tasks
                </label>
              </div>
            </div>

            {(categoryFilters.length > 0 || timeFilter || searchQuery) && (
              <button
                onClick={() => {
                  setCategoryFilters([]);
                  setTimeFilter(null);
                  setSearchQuery('');
                }}
                className="clear-filters-btn"
              >
                <X size={16} style={{ marginRight: '0.25rem' }} /> Clear All Filters
              </button>
            )}

            <div className="summary-card">
              <h3 className="summary-title">Summary</h3>
              <div className="summary-content">
                <p className="summary-item">Total Tasks: <span style={{ fontWeight: 700 }}>{tasks.length}</span></p>
                <p className="summary-item">Filtered: <span style={{ fontWeight: 700 }}>{filteredTasks.length}</span></p>
              </div>
            </div>
          </aside>

          <div className="calendar-section">
            <div className="calendar-nav-controls">
              <button onClick={goToPreviousMonth} className="nav-btn">
                <ChevronLeft size={20} />
              </button>
              <h2 className="month-display">{monthYearDisplay}</h2>
              <button onClick={goToNextMonth} className="nav-btn">
                <ChevronRight size={20} />
              </button>
            </div>

            <div
              ref={calendarRef}
              className="calendar-container"
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              {WeekDays.map(day => (
                <div key={day} className="day-header">
                  {day}
                </div>
              ))}

              {days.map((date, index) => {
                const isCurrentMonth = date.getMonth() === currentDate.getMonth();
                const isToday = isSameDay(date, new Date());
                const isSelected = isDateSelected(date);
                const dayOfWeek = getDay(date);

                return (
                  <div
                    key={index}
                    className={`calendar-cell
                      ${!isCurrentMonth ? 'cell-other-month' : ''}
                      ${isSelected ? 'cell-selected' : ''}
                      ${isToday ? 'cell-today' : ''}
                    `}
                    style={{
                      minHeight: `${cellHeight}px`,
                      height: `${cellHeight}px`,
                      borderRight: dayOfWeek === 6 ? 'none' : '1px solid #e5e7eb',
                      backgroundColor: dayOfWeek === 0 || dayOfWeek === 6 ? '#f9fafb' : isCurrentMonth ? 'white' : '#f9fafb',
                    }}
                    onMouseDown={() => handleMouseDown(date)}
                    onMouseEnter={() => handleMouseEnter(date)}
                    onMouseOver={(e) => {
                      if (draggingTask) {
                        const target = e.target as HTMLElement;
                        if (!target.closest('.task-bar') || target.closest('.calendar-cell') === e.currentTarget) {
                          handleTaskDrop(date);
                        }
                      }
                    }}
                  >
                    <div className="cell-date">
                      {format(date, 'd')}
                    </div>
                  </div>
                );
              })}

              {filteredTasks.map(task => renderTaskBar(task))}
            </div>
          </div>
        </div>
      </div>

      {showModal && dragSelection.startDate && dragSelection.endDate && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 className="modal-title">Create New Task</h3>

            <div className="mb-4 text-sm text-gray-600 bg-indigo-50 p-3 rounded-lg">
              <p>
                Selected Range: <span className="font-semibold text-indigo-700">
                  {`${format(dragSelection.startDate, 'MMM d, yyyy')} - ${format(dragSelection.endDate, 'MMM d, yyyy')}`}
                </span>
              </p>
            </div>

            <div className="form-group mb-4">
              <label className="form-label">Task Name *</label>
              <input
                type="text"
                value={newTaskName}
                onChange={(e) => setNewTaskName(e.target.value)}
                placeholder="Enter task name..."
                className="form-input"
                autoFocus
                onKeyPress={(e) => {
                  if (e.key === 'Enter' && newTaskName.trim()) createTask();
                }}
              />
            </div>

            <div className="form-group mb-4">
              <label className="form-label">Category *</label>
              <select
                value={newTaskCategory}
                onChange={(e) => setNewTaskCategory(e.target.value as TaskCategory)}
                className="form-select"
              >
                {(['To Do', 'In Progress', 'Review', 'Completed'] as const).map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="modal-actions">
              <button
                onClick={() => {
                  setShowModal(false);
                  setNewTaskName('');
                  setNewTaskCategory('To Do');
                  setDragSelection({ startDate: null, endDate: null, isSelecting: false });
                }}
                className="modal-btn modal-btn-cancel"
              >
                Cancel
              </button>
              <button
                onClick={createTask}
                disabled={!newTaskName.trim()}
                className="modal-btn modal-btn-create"
              >
                Create Task
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;