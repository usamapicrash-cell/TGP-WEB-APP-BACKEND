import React, { useState, useRef, useEffect, useCallback } from 'react';
import * as fabric from 'fabric';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../api/axios';
import { Spinner } from 'react-bootstrap';
import { toast } from 'react-hot-toast';

const TOOLS = [
    { id: 'Select', label: 'Select', key: 'V', icon: 'bi-cursor-fill' },
    { id: 'Pen', label: 'Draw', key: 'P', icon: 'bi-pencil-fill' },
    { id: 'Rectangle', label: 'Box', key: 'R', icon: 'bi-square' },
    { id: 'Circle', label: 'Circle', key: 'C', icon: 'bi-circle' },
    { id: 'Line', label: 'Line', key: 'L', icon: 'bi-dash-lg' },
    { id: 'Text', label: 'Text', key: 'T', icon: 'bi-fonts' },
    { id: 'Erase', label: 'Erase', key: 'E', icon: 'bi-eraser-fill' },
];

const COLORS = ['#212529', '#0d6efd', '#198754', '#dc3545', '#ffc107', '#ffffff'];

const jobNumber = (job) => {
    const raw = job?.job_number || job?.lead?.order_no || '';
    return String(raw).replace(/^JB-?/, '') || String(job?.id || '');
};

const GlazierDrawing = () => {
    const { jobId } = useParams();
    const navigate = useNavigate();

    const containerRef = useRef(null);
    const canvasRef = useRef(null);
    const fabricCanvasRef = useRef(null);
    const fileInputRef = useRef(null);

    const [assignedJobs, setAssignedJobs] = useState([]);
    const [selectedJobId, setSelectedJobId] = useState(jobId || '');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [canvasMounted, setCanvasMounted] = useState(false);

    const [activeTool, setActiveTool] = useState('Pen');
    const [activeColor, setActiveColor] = useState('#212529');
    const [strokeWidth, setStrokeWidth] = useState(3);
    const [showClearModal, setShowClearModal] = useState(false);
    const [historyInfo, setHistoryInfo] = useState({ canUndo: false, canRedo: false });

    // refs so canvas event handlers / shortcuts always see current values
    const toolRef = useRef(activeTool);
    const colorRef = useRef(activeColor);
    const strokeRef = useRef(strokeWidth);
    useEffect(() => { toolRef.current = activeTool; }, [activeTool]);
    useEffect(() => { colorRef.current = activeColor; }, [activeColor]);
    useEffect(() => { strokeRef.current = strokeWidth; }, [strokeWidth]);

    // Undo / redo
    const undoStackRef = useRef([]);
    const redoStackRef = useRef([]);
    const isPerformingAction = useRef(false);

    const syncHistoryInfo = () =>
        setHistoryInfo({ canUndo: undoStackRef.current.length > 1, canRedo: redoStackRef.current.length > 0 });

    const saveState = useCallback(() => {
        if (isPerformingAction.current) return;
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;
        const currentState = JSON.stringify(canvas.toJSON());
        const history = undoStackRef.current;
        if (history.length > 0 && history[history.length - 1] === currentState) return;
        undoStackRef.current.push(currentState);
        redoStackRef.current = [];
        syncHistoryInfo();
    }, []);

    /* ---------- 1. Fetch jobs ---------- */
    useEffect(() => {
        const fetchJobs = async () => {
            try {
                const res = await api.post('/jobs/glazier/all');
                const jobs = res.data.jobs || res.data;
                setAssignedJobs(Array.isArray(jobs) ? jobs : []);
            } catch (err) {
                console.error('Failed to fetch jobs', err);
                toast.error('Failed to load jobs');
            } finally {
                setLoading(false);
            }
        };
        fetchJobs();
    }, []);

    /* ---------- 2. Init Fabric canvas ---------- */
    useEffect(() => {
        if (!canvasMounted || !canvasRef.current || !containerRef.current) return undefined;
        if (fabricCanvasRef.current) return undefined;

        const width = containerRef.current.clientWidth || 800;
        const height = containerRef.current.clientHeight || 450;

        const canvas = new fabric.Canvas(canvasRef.current, {
            width,
            height,
            backgroundColor: '#ffffff',
            isDrawingMode: toolRef.current === 'Pen',
        });

        const pencil = new fabric.PencilBrush(canvas);
        pencil.color = colorRef.current;
        pencil.width = strokeRef.current;
        canvas.freeDrawingBrush = pencil;
        fabricCanvasRef.current = canvas;

        setTimeout(() => saveState(), 100);

        // Erase tool: tap/click any object to remove it
        const handleMouseDown = (opt) => {
            if (toolRef.current !== 'Erase' || !opt.target) return;
            canvas.remove(opt.target);
            canvas.discardActiveObject();
            canvas.requestRenderAll();
        };

        canvas.on('object:added', saveState);
        canvas.on('object:modified', saveState);
        canvas.on('object:removed', saveState);
        canvas.on('path:created', saveState);
        canvas.on('mouse:down', handleMouseDown);

        // Keep canvas size in step with its box (window resize, sidebar, orientation)
        const resize = () => {
            if (!fabricCanvasRef.current || !containerRef.current) return;
            fabricCanvasRef.current.setDimensions({
                width: containerRef.current.clientWidth,
                height: containerRef.current.clientHeight,
            });
            fabricCanvasRef.current.requestRenderAll();
        };
        let ro;
        if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(resize);
            ro.observe(containerRef.current);
        } else {
            window.addEventListener('resize', resize);
        }

        return () => {
            if (ro) ro.disconnect();
            else window.removeEventListener('resize', resize);
            canvas.off('object:added', saveState);
            canvas.off('object:modified', saveState);
            canvas.off('object:removed', saveState);
            canvas.off('path:created', saveState);
            canvas.off('mouse:down', handleMouseDown);
            canvas.dispose();
            fabricCanvasRef.current = null;
        };
    }, [canvasMounted, saveState]);

    const setCanvasRef = (node) => {
        canvasRef.current = node;
        if (node) setCanvasMounted(true);
    };

    /* ---------- Undo / redo ---------- */
    const handleUndo = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || undoStackRef.current.length <= 1) {
            toast.error('Nothing more to undo');
            return;
        }
        isPerformingAction.current = true;
        redoStackRef.current.push(undoStackRef.current.pop());
        const previousState = undoStackRef.current[undoStackRef.current.length - 1];
        canvas.loadFromJSON(previousState)
            .then(() => canvas.renderAll())
            .catch((err) => console.error('Undo error:', err))
            .finally(() => { isPerformingAction.current = false; syncHistoryInfo(); });
    }, []);

    const handleRedo = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || redoStackRef.current.length === 0) {
            toast.error('Nothing more to redo');
            return;
        }
        isPerformingAction.current = true;
        const nextState = redoStackRef.current.pop();
        undoStackRef.current.push(nextState);
        canvas.loadFromJSON(nextState)
            .then(() => canvas.renderAll())
            .catch((err) => console.error('Redo error:', err))
            .finally(() => { isPerformingAction.current = false; syncHistoryInfo(); });
    }, []);

    /* ---------- 3. Tool / brush switch ---------- */
    useEffect(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        canvas.isDrawingMode = activeTool === 'Pen';
        if (activeTool === 'Pen') {
            if (!canvas.freeDrawingBrush) canvas.freeDrawingBrush = new fabric.PencilBrush(canvas);
            canvas.freeDrawingBrush.color = activeColor;
            canvas.freeDrawingBrush.width = Number(strokeWidth);
        }

        // In Erase mode: no selection box, show a "not allowed" style cursor on objects
        canvas.selection = activeTool === 'Select';
        canvas.hoverCursor = activeTool === 'Erase' ? 'crosshair' : 'move';

        if (activeTool === 'Erase') {
            const activeObjects = canvas.getActiveObjects();
            if (activeObjects.length) {
                activeObjects.forEach((obj) => canvas.remove(obj));
                canvas.discardActiveObject();
                canvas.requestRenderAll();
            }
        }
    }, [activeTool, activeColor, strokeWidth]);

    const handleDeleteSelected = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;
        const activeObjects = canvas.getActiveObjects();
        if (activeObjects.length) {
            activeObjects.forEach((obj) => canvas.remove(obj));
            canvas.discardActiveObject();
            canvas.requestRenderAll();
        }
    }, []);

    const addShape = useCallback((shapeType) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        canvas.isDrawingMode = false;
        setActiveTool('Select');

        const color = colorRef.current;
        const sw = strokeRef.current;
        const posX = canvas.getWidth() / 2;
        const posY = canvas.getHeight() / 2;
        let shape;

        if (shapeType === 'Rectangle') {
            shape = new fabric.Rect({ left: posX - 60, top: posY - 50, fill: 'transparent', stroke: color, strokeWidth: sw, width: 120, height: 100 });
        } else if (shapeType === 'Circle') {
            shape = new fabric.Circle({ left: posX - 40, top: posY - 40, fill: 'transparent', stroke: color, strokeWidth: sw, radius: 40 });
        } else if (shapeType === 'Line') {
            shape = new fabric.Line([posX - 75, posY, posX + 75, posY], { stroke: color, strokeWidth: sw });
        } else if (shapeType === 'Text') {
            shape = new fabric.IText('1200mm', { left: posX - 40, top: posY, fontFamily: 'Arial', fill: color, fontSize: 22 });
        }

        if (shape) {
            canvas.add(shape);
            canvas.setActiveObject(shape);
            canvas.requestRenderAll();
        }
    }, []);

    const handleToolSelect = useCallback((toolId) => {
        if (['Rectangle', 'Circle', 'Line', 'Text'].includes(toolId)) {
            addShape(toolId);
        } else {
            setActiveTool(toolId);
        }
    }, [addShape]);

    /* ---------- Keyboard shortcuts ---------- */
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
            const canvas = fabricCanvasRef.current;
            if (canvas?.getActiveObject()?.isEditing) return; // typing inside a text box

            const key = e.key.toLowerCase();
            if ((e.ctrlKey || e.metaKey) && key === 'z') {
                e.preventDefault();
                if (e.shiftKey) handleRedo(); else handleUndo();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && key === 'y') {
                e.preventDefault();
                handleRedo();
                return;
            }
            if (e.ctrlKey || e.metaKey || e.altKey) return;

            const map = { v: 'Select', p: 'Pen', r: 'Rectangle', c: 'Circle', l: 'Line', t: 'Text', e: 'Erase' };
            if (map[key]) handleToolSelect(map[key]);
            else if (e.key === 'Delete' || e.key === 'Backspace') handleDeleteSelected();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleUndo, handleRedo, handleDeleteSelected, handleToolSelect]);

    const handleColorChange = (color) => {
        setActiveColor(color);
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;
        if (canvas.freeDrawingBrush) canvas.freeDrawingBrush.color = color;
        const activeObj = canvas.getActiveObject();
        if (activeObj) {
            if (activeObj.type === 'i-text' || activeObj.type === 'text') activeObj.set({ fill: color });
            else activeObj.set({ stroke: color });
            canvas.requestRenderAll();
            saveState();
        }
    };

    const handleImageUpload = (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (event) => {
            const dataUrl = event.target?.result;
            const canvas = fabricCanvasRef.current;
            if (!canvas || typeof dataUrl !== 'string') return;
            const imgElement = document.createElement('img');
            imgElement.onload = () => {
                try {
                    const fabricImage = new fabric.FabricImage(imgElement);
                    const canvasW = canvas.getWidth();
                    const canvasH = canvas.getHeight();
                    const scale = Math.min(canvasW / fabricImage.width, canvasH / fabricImage.height);
                    fabricImage.scale(scale);
                    fabricImage.set({
                        left: (canvasW - fabricImage.width * scale) / 2,
                        top: (canvasH - fabricImage.height * scale) / 2,
                        selectable: true,
                    });
                    canvas.add(fabricImage);
                    canvas.sendObjectToBack(fabricImage);
                    canvas.setActiveObject(fabricImage);
                    canvas.requestRenderAll();
                    saveState();
                    toast.success('Image added to the canvas');
                } catch (err) {
                    console.error('Error loading background image', err);
                    toast.error('Failed to load image');
                }
            };
            imgElement.onerror = () => toast.error('Failed to load image');
            imgElement.src = dataUrl;
        };
        reader.readAsDataURL(file);
        e.target.value = '';
    };

    const confirmClearCanvas = () => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;
        canvas.clear();
        canvas.backgroundColor = '#ffffff';
        canvas.renderAll();
        setShowClearModal(false);
        saveState();
        toast.success('Canvas cleared');
    };

    const handleSaveSketch = async () => {
        if (!selectedJobId) {
            toast.error('Please select a job first');
            return;
        }
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const toastId = toast.loading('Saving sketch to Before Work...');
        setSaving(true);
        try {
            canvas.discardActiveObject();
            canvas.renderAll();
            const dataUrl = canvas.toDataURL({ format: 'png', quality: 1 });
            const blob = await (await fetch(dataUrl)).blob();
            const file = new File([blob], `sketch_${selectedJobId}_${Date.now()}.png`, { type: 'image/png' });

            const formData = new FormData();
            formData.append('file', file);
            formData.append('type', 'before');

            await api.post(`/jobs/${selectedJobId}/media`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            toast.success('Sketch saved to Media', { id: toastId });
        } catch (error) {
            console.error('Error saving sketch', error);
            toast.error('Failed to save sketch', { id: toastId });
        } finally {
            setSaving(false);
        }
    };

    const handleJobSelect = (id) => {
        setSelectedJobId(id);
        navigate(`/glazier/drawing/${id}`, { replace: true });
    };

    // close the clear dialog with Escape
    useEffect(() => {
        if (!showClearModal) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setShowClearModal(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [showClearModal]);

    const noJob = !selectedJobId;

    return (
        <div className="gw-page">
            {/* ---------- Heading ---------- */}
            <div className="gw-head">
                <div className="min-w-0">
                    <h2 className="gw-title">Drawing workbench</h2>
                    <p className="gw-sub">Sketch, measure and mark up photos, then save them to the job.</p>
                </div>
                <input type="file" ref={fileInputRef} onChange={handleImageUpload} accept="image/*" hidden />
                <button
                    type="button"
                    className="gw-outline-btn"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={noJob}
                    title="Add a photo or blueprint as background"
                >
                    <i className="bi bi-image"></i>
                    <span className="gw-hide-xs">Add photo</span>
                </button>
            </div>

            {/* ---------- Job picker ---------- */}
            <div className="gw-section-label">Select job</div>
            {loading ? (
                <div className="gw-jobs">
                    {[1, 2, 3].map((i) => <div key={i} className="gw-skel" style={{ width: 160, height: 58, borderRadius: 14, flexShrink: 0 }} />)}
                </div>
            ) : assignedJobs.length === 0 ? (
                <div className="gw-note">
                    <i className="bi bi-info-circle"></i> No jobs assigned yet. You need a job to save a sketch.
                </div>
            ) : (
                <div className="gw-jobs">
                    {assignedJobs.map((job) => {
                        const selected = String(selectedJobId) === String(job.id);
                        return (
                            <button
                                key={job.id}
                                type="button"
                                onClick={() => handleJobSelect(job.id)}
                                className={`gw-job ${selected ? 'active' : ''}`}
                                aria-pressed={selected}
                            >
                                <span className="gw-job-no">#{jobNumber(job)}</span>
                                <span className="gw-job-name">{job.lead?.client_name || job.title || 'No name'}</span>
                                {selected && <i className="bi bi-check-circle-fill gw-job-check"></i>}
                            </button>
                        );
                    })}
                </div>
            )}

            <div className={`gw-workspace ${noJob ? 'disabled' : ''}`} aria-disabled={noJob}>
                {/* ---------- Toolbar ---------- */}
                <div className="gw-toolbar">
                    <div className="gw-tools" role="toolbar" aria-label="Drawing tools">
                        {TOOLS.map((tool) => (
                            <button
                                key={tool.id}
                                type="button"
                                className={`gw-tool ${activeTool === tool.id ? 'active' : ''}`}
                                onClick={() => handleToolSelect(tool.id)}
                                title={`${tool.label} (${tool.key})`}
                                aria-label={tool.label}
                                aria-pressed={activeTool === tool.id}
                            >
                                <i className={`bi ${tool.icon}`}></i>
                                <span className="gw-tool-label">{tool.label}</span>
                            </button>
                        ))}
                    </div>

                    <div className="gw-history">
                        <button type="button" className="gw-mini" onClick={handleUndo} disabled={!historyInfo.canUndo} title="Undo (Ctrl+Z)" aria-label="Undo">
                            <i className="bi bi-arrow-counterclockwise"></i>
                        </button>
                        <button type="button" className="gw-mini" onClick={handleRedo} disabled={!historyInfo.canRedo} title="Redo (Ctrl+Y)" aria-label="Redo">
                            <i className="bi bi-arrow-clockwise"></i>
                        </button>
                        <button type="button" className="gw-mini danger" onClick={handleDeleteSelected} title="Delete selected (Delete)" aria-label="Delete selected">
                            <i className="bi bi-trash3"></i>
                        </button>
                        <button type="button" className="gw-mini danger-solid" onClick={() => setShowClearModal(true)} title="Clear all" aria-label="Clear all">
                            <i className="bi bi-x-lg"></i>
                            <span className="gw-hide-xs">Clear</span>
                        </button>
                    </div>
                </div>

                {/* ---------- Style row ---------- */}
                <div className="gw-style">
                    <div className="gw-colors" aria-label="Colour">
                        {COLORS.map((c) => (
                            <button
                                key={c}
                                type="button"
                                className={`gw-swatch ${activeColor === c ? 'active' : ''}`}
                                style={{ backgroundColor: c }}
                                onClick={() => handleColorChange(c)}
                                aria-label={`Colour ${c}`}
                                aria-pressed={activeColor === c}
                            />
                        ))}
                    </div>
                    <div className="gw-stroke">
                        <span className="gw-stroke-preview">
                            <span style={{ width: Math.max(4, strokeWidth * 1.6), height: Math.max(4, strokeWidth * 1.6), background: activeColor === '#ffffff' ? '#cbd5e1' : activeColor }} />
                        </span>
                        <input
                            type="range"
                            className="gw-range"
                            min="1"
                            max="15"
                            value={strokeWidth}
                            onChange={(e) => setStrokeWidth(parseInt(e.target.value, 10))}
                            aria-label="Stroke width"
                        />
                        <span className="gw-stroke-val">{strokeWidth}px</span>
                    </div>
                </div>

                {/* ---------- Canvas ---------- */}
                <div ref={containerRef} className="gw-canvas-box">
                    <canvas ref={setCanvasRef} />
                    {(loading || noJob) && (
                        <div className="gw-canvas-overlay">
                            {loading ? (
                                <Spinner animation="border" style={{ color: '#34497e' }} />
                            ) : (
                                <div className="gw-overlay-card">
                                    <i className="bi bi-hand-index"></i>
                                    <span>Select a job above to start drawing</span>
                                </div>
                            )}
                        </div>
                    )}
                    <span className="gw-tool-hint">
                        <i className={`bi ${TOOLS.find((t) => t.id === activeTool)?.icon}`}></i>
                        {activeTool === 'Erase' ? 'Tap a shape to erase it' : TOOLS.find((t) => t.id === activeTool)?.label}
                    </span>
                </div>

                {/* ---------- Save ---------- */}
                <button type="button" onClick={handleSaveSketch} disabled={noJob || saving} className="gw-save">
                    {saving ? <Spinner size="sm" /> : <i className="bi bi-cloud-arrow-up-fill"></i>}
                    Save to Before Work
                </button>
            </div>

            {/* ---------- Clear confirmation ---------- */}
            {showClearModal && (
                <div className="gw-modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowClearModal(false); }}>
                    <div className="gw-modal" role="dialog" aria-modal="true" aria-labelledby="gw-clear-title">
                        <span className="gw-modal-icon"><i className="bi bi-exclamation-triangle"></i></span>
                        <h3 id="gw-clear-title" className="gw-modal-title">Clear the canvas?</h3>
                        <p className="gw-modal-text">Everything on the canvas will be erased. You can still undo this.</p>
                        <div className="gw-modal-actions">
                            <button type="button" className="gw-btn" onClick={() => setShowClearModal(false)}>Cancel</button>
                            <button type="button" className="gw-btn danger" onClick={confirmClearCanvas}>Clear all</button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                .gw-page { --gw-navy: #34497e; --gw-text: #2f3542; --gw-muted: #8a94a6; --gw-border: #eef1f5; color: var(--gw-text); }
                .min-w-0 { min-width: 0; }

                .gw-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
                .gw-title { font-size: 1.25rem; font-weight: 700; margin: 0; }
                .gw-sub { font-size: .8rem; color: var(--gw-muted); margin: 2px 0 0; }
                .gw-outline-btn {
                    flex-shrink: 0; display: inline-flex; align-items: center; gap: 6px; height: 40px; padding: 0 14px;
                    border-radius: 12px; border: 1px solid #dfe5ee; background: #fff; color: var(--gw-navy); font-weight: 600; font-size: .84rem;
                }
                .gw-outline-btn:hover:not(:disabled) { background: #f4f6fa; }
                .gw-outline-btn:disabled { opacity: .5; }

                .gw-section-label { font-size: .72rem; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--gw-muted); margin-bottom: 8px; }
                .gw-jobs { display: flex; gap: 10px; overflow-x: auto; padding: 2px 2px 8px; margin-bottom: 12px; scrollbar-width: thin; }
                .gw-job {
                    position: relative; flex-shrink: 0; width: 170px; text-align: left; padding: 10px 14px; border-radius: 14px;
                    border: 1px solid #e5e9f0; background: #fff; display: flex; flex-direction: column; gap: 2px;
                    transition: all .15s ease;
                }
                .gw-job:hover { border-color: #c9d3e4; }
                .gw-job.active { background: var(--gw-navy); border-color: var(--gw-navy); color: #fff; box-shadow: 0 8px 18px rgba(52,73,126,.25); }
                .gw-job-no { font-size: .72rem; font-weight: 700; color: var(--gw-muted); }
                .gw-job.active .gw-job-no { color: rgba(255,255,255,.7); }
                .gw-job-name { font-size: .88rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 18px; }
                .gw-job-check { position: absolute; top: 10px; right: 10px; font-size: .9rem; }
                .gw-note { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border-radius: 14px; background: #fff4e0; color: #8a5300; font-size: .82rem; margin-bottom: 12px; }

                .gw-workspace { display: flex; flex-direction: column; gap: 10px; }
                .gw-workspace.disabled .gw-toolbar, .gw-workspace.disabled .gw-style { opacity: .5; pointer-events: none; }

                /* toolbar */
                .gw-toolbar, .gw-style {
                    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
                    background: #fff; border: 1px solid var(--gw-border); border-radius: 16px; padding: 8px;
                    box-shadow: 0 1px 2px rgba(16,24,40,.04);
                }
                .gw-tools { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; min-width: 0; flex: 1 1 auto; }
                .gw-tools::-webkit-scrollbar { display: none; }
                .gw-tool {
                    flex-shrink: 0; height: 40px; min-width: 40px; padding: 0 10px; border: 0; border-radius: 11px;
                    background: transparent; color: #5b6575; font-size: .82rem; font-weight: 600;
                    display: inline-flex; align-items: center; justify-content: center; gap: 6px; transition: all .15s ease;
                }
                .gw-tool i { font-size: 1rem; }
                .gw-tool:hover { background: #f4f6fa; color: var(--gw-text); }
                .gw-tool.active { background: var(--gw-navy); color: #fff; box-shadow: 0 4px 10px rgba(52,73,126,.25); }
                .gw-history { display: flex; gap: 4px; flex-shrink: 0; }
                .gw-mini {
                    height: 40px; min-width: 40px; padding: 0 10px; border-radius: 11px; border: 1px solid #e5e9f0; background: #fff;
                    color: #5b6575; display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: .82rem; font-weight: 600;
                }
                .gw-mini:hover:not(:disabled) { background: #f4f6fa; }
                .gw-mini:disabled { opacity: .4; }
                .gw-mini.danger { color: #c62828; }
                .gw-mini.danger:hover { background: #fdecec; border-color: #f7c9c9; }
                .gw-mini.danger-solid { background: #fdecec; border-color: #f7c9c9; color: #c62828; }

                /* style row */
                .gw-colors { display: flex; align-items: center; gap: 8px; padding-left: 4px; }
                .gw-swatch {
                    width: 28px; height: 28px; border-radius: 50%; border: 2px solid #fff; padding: 0;
                    box-shadow: 0 0 0 1px #d5dbe5; transition: transform .12s ease, box-shadow .12s ease;
                }
                .gw-swatch.active { transform: scale(1.12); box-shadow: 0 0 0 2px var(--gw-navy); }
                .gw-stroke { display: flex; align-items: center; gap: 10px; flex: 1 1 180px; min-width: 160px; max-width: 320px; padding-right: 4px; }
                .gw-stroke-preview { width: 28px; height: 28px; border-radius: 8px; background: #f4f6fa; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
                .gw-stroke-preview span { border-radius: 50%; }
                .gw-range { flex: 1; min-width: 0; accent-color: var(--gw-navy); }
                .gw-stroke-val { font-size: .76rem; font-weight: 700; color: #5b6575; min-width: 34px; text-align: right; font-variant-numeric: tabular-nums; }

                /* canvas */
                .gw-canvas-box {
                    position: relative; width: 100%; height: 56vh; min-height: 320px; border-radius: 18px; overflow: hidden;
                    background: #fff; border: 1px solid #e5e9f0; box-shadow: 0 8px 24px rgba(16,24,40,.06);
                    background-image: radial-gradient(#e7ebf2 1px, transparent 1px); background-size: 18px 18px;
                    touch-action: none;
                }
                .gw-canvas-overlay { position: absolute; inset: 0; z-index: 3; display: flex; align-items: center; justify-content: center; background: rgba(246,248,251,.75); backdrop-filter: blur(1px); }
                .gw-overlay-card { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 16px 20px; border-radius: 16px; background: #fff; box-shadow: 0 8px 24px rgba(16,24,40,.10); font-size: .86rem; font-weight: 600; color: #4b5563; text-align: center; }
                .gw-overlay-card i { font-size: 1.6rem; color: var(--gw-navy); }
                .gw-tool-hint {
                    position: absolute; left: 10px; bottom: 10px; z-index: 2; pointer-events: none;
                    display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 999px;
                    background: rgba(47,53,66,.78); color: #fff; font-size: .72rem; font-weight: 600;
                }

                .gw-save {
                    width: 100%; height: 52px; border: 0; border-radius: 14px; background: var(--gw-navy); color: #fff;
                    font-weight: 700; font-size: .95rem; display: flex; align-items: center; justify-content: center; gap: 8px;
                    box-shadow: 0 10px 22px rgba(52,73,126,.28); transition: filter .15s ease, transform .1s ease;
                }
                .gw-save:hover:not(:disabled) { filter: brightness(1.08); }
                .gw-save:active:not(:disabled) { transform: scale(.99); }
                .gw-save:disabled { opacity: .55; box-shadow: none; cursor: not-allowed; }

                /* modal */
                .gw-modal-overlay { position: fixed; inset: 0; z-index: 2000; background: rgba(15,23,42,.5); display: flex; align-items: center; justify-content: center; padding: 16px; }
                .gw-modal { width: 100%; max-width: 340px; background: #fff; border-radius: 20px; padding: 24px 20px 18px; text-align: center; box-shadow: 0 24px 60px rgba(15,23,42,.35); animation: gwPop .18s ease; }
                .gw-modal-icon { width: 54px; height: 54px; border-radius: 16px; background: #fff4e0; color: #d08700; display: inline-flex; align-items: center; justify-content: center; font-size: 1.5rem; margin-bottom: 10px; }
                .gw-modal-title { font-size: 1.02rem; font-weight: 700; margin: 0 0 4px; }
                .gw-modal-text { font-size: .82rem; color: var(--gw-muted); margin: 0 0 16px; }
                .gw-modal-actions { display: flex; gap: 8px; }
                .gw-btn { flex: 1; height: 42px; border-radius: 12px; border: 1px solid #e5e9f0; background: #fff; font-weight: 600; font-size: .86rem; color: var(--gw-text); }
                .gw-btn.danger { background: #d32f2f; border-color: #d32f2f; color: #fff; }
                @keyframes gwPop { from { opacity: 0; transform: scale(.96); } to { opacity: 1; transform: none; } }

                .gw-skel { background: linear-gradient(90deg, #eef1f4 25%, #e3e7eb 50%, #eef1f4 75%); background-size: 200% 100%; animation: gwShimmer 1.4s infinite; }
                @keyframes gwShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }

                /* phones: icon-only tools, taller canvas */
                @media (max-width: 767.98px) {
                    .gw-tool-label { display: none; }
                    .gw-tool { width: 42px; padding: 0; }
                    .gw-toolbar { flex-wrap: nowrap; }
                    .gw-tools { gap: 2px; }
                    .gw-history { gap: 2px; }
                    .gw-mini { min-width: 38px; padding: 0 8px; }
                    .gw-canvas-box { height: 58vh; }
                    .gw-stroke { max-width: none; }
                }
                @media (max-width: 420px) {
                    .gw-hide-xs { display: none; }
                    .gw-toolbar { flex-wrap: wrap; }
                    .gw-tools { flex: 1 1 100%; justify-content: space-between; }
                    .gw-history { flex: 1 1 100%; justify-content: flex-end; }
                }
                @media (prefers-reduced-motion: reduce) { .gw-skel { animation: none; } .gw-modal { animation: none; } }
            `}</style>
        </div>
    );
};

export default GlazierDrawing;