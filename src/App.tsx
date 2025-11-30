import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Calendar, Search, X, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react';
import {
  startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval,
  isSameDay, format, isWithinInterval, addMonths, subMonths, getDay,
  addDays, differenceInCalendarDays, startOfDay, endOfDay
} from 'date-fns';
import './App.css';
// --- Types ---
/**
 * @typedef {('To Do' | 'In Progress' | 'Review' | 'Completed')} TaskCategory

 * @typedef {object} Task
 * @property {string} id - Unique ID for the task.
 * @property {string} name - The task name.
 * @property {Date} startDate - The start date of the task.
 * @property {Date} endDate - The end date of the task.
 * @property {TaskCategory} category - The task category.
 */

/**
 * @typedef {object} DragSelection
 * @property {Date | null} startDate
 * @property {Date | null} endDate
 * @property {boolean} isSelecting
 */

// --- Constants & Utilities ---

// Map categories to the custom CSS classes provided
const CategoryColors = {
  'To Do': 'task-todo',
  'In Progress': 'task-inprogress',
  'Review': 'task-review',
  'Completed': 'task-completed',
};

const WeekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Utility function to get the 42 days for the calendar view
const getCalendarDays = (date) => {
  // Start the week on Sunday (weekStartsOn: 0)
  const start = startOfWeek(startOfMonth(date), { weekStartsOn: 0 });
  const end = endOfWeek(endOfMonth(date), { weekStartsOn: 0 });
  return eachDayOfInterval({ start, end });
};

// --- Main Component ---

const App = () => {
  const [currentDate, setCurrentDate] = useState(new Date());
  /** @type {[Task[], React.Dispatch<React.SetStateAction<Task[]>>]} */
  const [tasks, setTasks] = useState([]);
  /** @type {[DragSelection, React.Dispatch<React.SetStateAction<DragSelection>>]} */
  const [dragSelection, setDragSelection] = useState({ startDate: null, endDate: null, isSelecting: false });
  const [showModal, setShowModal] = useState(false);
  const [newTaskName, setNewTaskName] = useState('');
  /** @type {[TaskCategory, React.Dispatch<React.SetStateAction<TaskCategory>>]} */
  const [newTaskCategory, setNewTaskCategory] = useState('To Do');
  /** @type {[Task | null, React.Dispatch<React.SetStateAction<Task | null>>]} */
  const [draggingTask, setDraggingTask] = useState(null);
  const [resizingTask, setResizingTask] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilters, setCategoryFilters] = useState([]);
  const [timeFilter, setTimeFilter] = useState(null);

  const calendarRef = useRef(null);

  // 42 days array for the grid
  const days = getCalendarDays(currentDate);

  // Month name display using date-fns format
  const monthYearDisplay = format(currentDate, 'MMMM yyyy');

  // Load initial (mock) tasks on mount
  useEffect(() => {
    const today = new Date();
    const mockTasks = [
      { id: '1', name: 'Project Kickoff', startDate: addDays(today, -3), endDate: addDays(today, 1), category: 'In Progress' },
      { id: '2', name: 'Design Review', startDate: addDays(today, 5), endDate: addDays(today, 5), category: 'Review' },
      { id: '3', name: 'Client Demo Prep', startDate: addDays(today, 10), endDate: addDays(today, 15), category: 'To Do' },
      { id: '4', name: 'Final Testing', startDate: addDays(today, 13), endDate: addDays(today, 20), category: 'Completed' },
    ];
    setTasks(mockTasks);
  }, []);

  // Filter tasks based on state
  const filteredTasks = tasks.filter(task => {
    // 1. Search Query Filter
    if (searchQuery && !task.name.toLowerCase().includes(searchQuery.toLowerCase())) {
      return false;
    }

    // 2. Category Filter
    if (categoryFilters.length > 0 && !categoryFilters.includes(task.category)) {
      return false;
    }

    // 3. Time Filter
    if (timeFilter) {
      const today = startOfDay(new Date());
      let weeks = 0;
      if (timeFilter === '1week') weeks = 7;
      if (timeFilter === '2weeks') weeks = 14;
      if (timeFilter === '3weeks') weeks = 21;

      const filterEndDate = endOfDay(addDays(today, weeks - 1));

      // Task must start (or end) within the filter range
      if (task.startDate > filterEndDate) {
        return false;
      }
    }

    return true;
  });

  /**
   * Calculates the position (grid cell indices) for a task on the calendar grid.
   * @param {Task} task
   * @returns {{startRow: number, endRow: number, startCol: number, endCol: number, startIndex: number, endIndex: number} | null}
   */
  const getTaskPosition = useCallback((task) => {
    // Finds the index of the day in the 42-day grid array
    const startIndex = days.findIndex(d => isSameDay(d, task.startDate));
    const endIndex = days.findIndex(d => isSameDay(d, task.endDate));

    if (startIndex === -1 || endIndex === -1) return null;

    const startRow = Math.floor(startIndex / 7);
    const endRow = Math.floor(endIndex / 7);
    const startCol = startIndex % 7;
    const endCol = endIndex % 7;

    return { startRow, endRow, startCol, endCol, startIndex, endIndex };
  }, [days]);

  /**
   * Calculates the non-overlapping layer (z-index essentially) for each task.
   * This is crucial for rendering multiple tasks in one day cell.
   * @returns {{taskLayers: {[key: string]: number}, ma
   * xLayersPerCell: {[key: string]: number}}}
   */
  const calculateTaskLayers = () => {
    const taskLayers = {};
    const dateOccupied = {}; // Stores layers used for a given date (date string -> layer[])
    const maxLayersPerCell = {}; // Stores the maximum number of layers needed in any cell

    // Sort tasks by length descending so longer tasks are placed first, minimizing overlap issues
    const sortedTasks = filteredTasks.sort((a, b) =>
      differenceInCalendarDays(b.endDate, b.startDate) - differenceInCalendarDays(a.endDate, a.startDate)
    );

    sortedTasks.forEach(task => {
      const pos = getTaskPosition(task);
      if (!pos) return;

      let layer = 0;
      let foundLayer = false;

      while (!foundLayer) {
        let canUseLayer = true;

        // Check every day the task spans
        for (let i = pos.startIndex; i <= pos.endIndex; i++) {
          const date = days[i];
          const dateKey = format(date, 'yyyy-MM-dd'); // Use date-fns for key

          if (!dateOccupied[dateKey]) dateOccupied[dateKey] = [];

          if (dateOccupied[dateKey].includes(layer)) {
            canUseLayer = false;
            break;
          }
        }

        if (canUseLayer) {
          // Reserve the layer for all spanned days
          for (let i = pos.startIndex; i <= pos.endIndex; i++) {
            const date = days[i];
            const dateKey = format(date, 'yyyy-MM-dd');

            if (!dateOccupied[dateKey]) dateOccupied[dateKey] = [];
            dateOccupied[dateKey].push(layer);

            // Update max layers for cell height calculation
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

  // --- Handlers ---

  const handleMouseDown = (date) => {
    // Prevent starting a new selection if already dragging/resizing a task
    if (draggingTask || resizingTask) return;

    setDragSelection({
      startDate: date,
      endDate: date,
      isSelecting: true
    });
  };

  const handleMouseEnter = (date) => {
    if (dragSelection.isSelecting && dragSelection.startDate) {
      setDragSelection(prev => ({ ...prev, endDate: date }));
    }
    // Handle resizing on mouse enter
    if (resizingTask) {
      handleResize(date);
    }
  };

  const handleMouseUp = () => {
    // 1. Finalize Drag Selection (New Task Creation)
    if (dragSelection.isSelecting && dragSelection.startDate && dragSelection.endDate) {
      const { startDate, endDate } = dragSelection;

      // Only show modal if a valid selection range exists (more than 0 days)
      if (differenceInCalendarDays(startDate, endDate) !== 0 || isSameDay(startDate, endDate)) {
        setShowModal(true);
      }
      setDragSelection(prev => ({ ...prev, isSelecting: false }));
    }

    // 2. Finalize Task Dragging
    if (draggingTask) {
      setDraggingTask(null);
    }

    // 3. Finalize Task Resizing
    if (resizingTask) {
      setResizingTask(null);
    }
  };

  const createTask = () => {
    if (!newTaskName.trim() || !dragSelection.startDate || !dragSelection.endDate) return;

    // Ensure start is before or equal to end, regardless of drag direction
    const start = dragSelection.startDate < dragSelection.endDate ? startOfDay(dragSelection.startDate) : startOfDay(dragSelection.endDate);
    const end = dragSelection.startDate < dragSelection.endDate ? endOfDay(dragSelection.endDate) : endOfDay(dragSelection.startDate);

    const newTask = {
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

  const handleTaskDragStart = (task, e) => {
    e.stopPropagation(); // Prevent cell selection from starting
    setDraggingTask(task);
  };

  const handleTaskDrop = (date) => {
    if (!draggingTask) return;

    // Calculate the duration of the task in full days
    const durationDays = differenceInCalendarDays(draggingTask.endDate, draggingTask.startDate);

    // New start date is the date of the cell dropped onto
    const newStartDate = startOfDay(date);

    // Calculate the new end date
    const newEndDate = endOfDay(addDays(newStartDate, durationDays));

    // Update tasks state
    setTasks(tasks.map(t =>
      t.id === draggingTask.id ?
        { ...t, startDate: newStartDate, endDate: newEndDate } :
        t
    ));
    // NOTE: setDraggingTask(null) is done in handleMouseUp
  };

  const handleResizeStart = (task, edge, e) => {
    e.stopPropagation(); // Prevent drag selection
    setResizingTask({ task, edge });
  };

  const handleResize = (date) => {
    if (!resizingTask) return;

    const { task, edge } = resizingTask;

    if (edge === 'start') {
      const newStart = startOfDay(date);
      // Ensure new start date is not after the current end date
      if (newStart <= task.endDate) {
        setTasks(tasks.map(t =>
          t.id === task.id ? { ...t, startDate: newStart } : t
        ));
      }
    } else { // edge === 'end'
      const newEnd = endOfDay(date);
      // Ensure new end date is not before the current start date
      if (newEnd >= task.startDate) {
        setTasks(tasks.map(t =>
          t.id === task.id ? { ...t, endDate: newEnd } : t
        ));
      }
    }
  };

  const deleteTask = (taskId) => {
    setTasks(tasks.filter(t => t.id !== taskId));
  };

  const toggleCategoryFilter = (category) => {
    setCategoryFilters(prev => prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category]);
  };

  const isDateSelected = (date) => {
    if (!dragSelection.startDate || !dragSelection.endDate) return false;

    // Ensure start and end are in correct order for comparison
    const start = dragSelection.startDate < dragSelection.endDate ? dragSelection.startDate : dragSelection.endDate;
    const end = dragSelection.startDate < dragSelection.endDate ? dragSelection.endDate : dragSelection.startDate;

    // Use date-fns for range check
    return isWithinInterval(date, { start: startOfDay(start), end: endOfDay(end) });
  };

  const goToPreviousMonth = () => {
    setCurrentDate(subMonths(currentDate, 1));
  };

  const goToNextMonth = () => {
    setCurrentDate(addMonths(currentDate, 1));
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  // Calculate task layers and cell height
  const { taskLayers, maxLayersPerCell } = calculateTaskLayers();
  const maxTasksInAnyCell = Math.max(...Object.values(maxLayersPerCell), 1);
  const baseCellHeight = 100;
  // Dynamic height for task bars to fit in the cell
  const taskHeight = Math.min(28, Math.max(16, (baseCellHeight - 30) / maxTasksInAnyCell));
  // Dynamic cell height to accommodate all tasks plus padding
  const cellHeight = Math.max(baseCellHeight, 40 + (maxTasksInAnyCell * (taskHeight + 2)));

  // --- Rendering Functions ---

  const renderTaskBar = (task) => {
    const pos = getTaskPosition(task);
    if (!pos) return null;

    const { startRow, endRow, startCol, endCol } = pos;
    const isDragging = draggingTask?.id === task.id;
    const layer = taskLayers[task.id] || 0;

    const segments = [];
    // A task might span multiple rows (weeks)
    for (let row = startRow; row <= endRow; row++) {
      const isFirstRow = row === startRow;
      const isLastRow = row === endRow;
      // Start column is the task's start column for the first row, otherwise 0 (Sunday)
      const colStart = isFirstRow ? startCol : 0;
      // End column is the task's end column for the last row, otherwise 6 (Saturday)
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

    // Render each segment of the task bar
    return segments.map((segment, segIndex) => (
      <div
        key={`${task.id}-${segIndex}`}
        className={`task-bar ${CategoryColors[task.category]} ${isDragging ? 'task-dragging' : ''}
          ${segment.isFirstRow && segment.isLastRow ? 'task-rounded' : ''}
          ${segment.isFirstRow && !segment.isLastRow ? 'task-rounded-left' : ''}
          ${segment.isLastRow && !segment.isFirstRow ? 'task-rounded-right' : ''}
        `}
        style={{
          // Task positioning logic:
          // Task is offset by header height (40px) + layer offset (layer * (taskHeight + 2px margin))
          top: `${segment.row * cellHeight + 150 + (layer * (taskHeight + 2))}px`,
          left: `${segment.left}%`,
          width: `${segment.width - 3}%`,
          height: `${taskHeight}px`,
          fontSize: `${Math.max(10, taskHeight - 8)}px`, // Dynamic font size
          padding: '0 0.5rem', // Apply padding for visual comfort
        }}
        onMouseDown={(e) => handleTaskDragStart(task, e)}
        title={`${task.name} (${format(task.startDate, 'MMM d')} - ${format(task.endDate, 'MMM d')})`}
      >
        {/* Only show name and resize handle on the first segment (leftmost part) */}
        {segment.isFirstRow && (
          <>
            {/* Left Resize Handle */}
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

        {/* Only show delete and resize handle on the last segment (rightmost part) */}
        {segment.isLastRow && (
          <>
            {/* Delete Button */}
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

            {/* Right Resize Handle */}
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
        {/* Header and Controls */}
        <header className="header">
          <div className="header-left">
            <Calendar className="calendar-icon" />
            <h1 className="title">Task Planner</h1>
          </div>
          <div className="header-right">
            <button
              onClick={goToToday}
              className="today-btn"
            >
              Today
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <div className="main-grid">

          {/* Sidebar: Search, Filters, Summary */}
          <aside className="filters-panel">
            <h2 className="text-xl font-bold text-gray-700 mb-4 border-b pb-2">Filters & Summary</h2>

            {/* Search */}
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

            {/* Categories Filter */}
            <div className="filter-section">
              <h3 className="filter-label">Categories</h3>
              <div className="checkbox-group">
                {(['To Do', 'In Progress', 'Review', 'Completed']).map(category => (
                  <label key={category} className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={categoryFilters.includes(category)}
                      onChange={() => toggleCategoryFilter(category)}
                      className="checkbox-input"
                    />
                    <span className="category-text" style={{ color: CategoryColors[category] }}>{category}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Time Range Filter */}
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

            {/* Clear Filters Button */}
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

            {/* Summary */}
            <div className="summary-card">
              <h3 className="summary-title">Summary</h3>
              <div className="summary-content">
                <p className="summary-item">Total Tasks: <span style={{ fontWeight: 700 }}>{tasks.length}</span></p>
                <p className="summary-item">Filtered: <span style={{ fontWeight: 700 }}>{filteredTasks.length}</span></p>
              </div>
            </div>
          </aside>

          {/* Calendar Grid */}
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
              {/* Day Names Header */}
              {WeekDays.map(day => (
                <div key={day} className="day-header">
                  {day}
                </div>
              ))}

              {/* Calendar Cells */}
              {days.map((date, index) => {
                const isCurrentMonth = date.getMonth() === currentDate.getMonth();
                const isToday = isSameDay(date, new Date());
                const isSelected = isDateSelected(date);
                const dayOfWeek = getDay(date); // 0 (Sun) to 6 (Sat)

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
                      // Apply border-right styling based on its column position
                      borderRight: dayOfWeek === 6 ? 'none' : '1px solid #e5e7eb',
                      backgroundColor: dayOfWeek === 0 || dayOfWeek === 6 ? '#f9fafb' : isCurrentMonth ? 'white' : '#f9fafb',
                    }}
                    onMouseDown={() => handleMouseDown(date)}
                    onMouseEnter={() => handleMouseEnter(date)}
                    onMouseOver={(e) => {
                      if (draggingTask) {
                        if (!e.target.closest('.task-bar') || e.target.closest('.calendar-cell') === e.currentTarget) {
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

              {/* Task Bars Overlay */}
              {filteredTasks.map(renderTaskBar)}
            </div>
          </div>
        </div>
      </div>


      {/* Modal for Creating New Task */}
      {showModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3 className="modal-title">Create New Task</h3>

            <div className="mb-4 text-sm text-gray-600 bg-indigo-50 p-3 rounded-lg">
              <p>
                Selected Range: <span className="font-semibold text-indigo-700">
                  {format(dragSelection.startDate, 'MMM d, yyyy')} - {format(dragSelection.endDate, 'MMM d, yyyy')}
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
                onChange={(e) => setNewTaskCategory(e.target.value)}
                className="form-select"
              >
                {['To Do', 'In Progress', 'Review', 'Completed'].map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            {/* Modal Actions */}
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