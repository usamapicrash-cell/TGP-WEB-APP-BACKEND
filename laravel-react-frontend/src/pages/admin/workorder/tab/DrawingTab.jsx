import React, { useState, useRef, useEffect, useCallback } from 'react';
import * as fabric from 'fabric';
import api from '../../../../api/axios';
import { toast } from 'react-hot-toast';

const DrawingTab = ({ orderId, onUpdate }) => {
    const containerRef = useRef(null);
    const canvasRef = useRef(null);
    const fabricCanvasRef = useRef(null);
    const fileInputRef = useRef(null);

    // State
    const [canvasMounted, setCanvasMounted] = useState(false);
    const [saving, setSaving] = useState(false);
    const [activeTool, setActiveTool] = useState('Pen');
    const [activeColor, setActiveColor] = useState('#212529');
    const [strokeWidth, setStrokeWidth] = useState(3);
    const [showClearModal, setShowClearModal] = useState(false);

    // Undo / Redo Stacks & Flags
    const undoStackRef = useRef([]);
    const redoStackRef = useRef([]);
    const isPerformingAction = useRef(false);

    const tools = [
        { id: 'Select', label: 'Select (V)', icon: 'bi-cursor-fill' },
        { id: 'Pen', label: 'Draw (P)', icon: 'bi-pencil-fill' },
        { id: 'Rectangle', label: 'Box (R)', icon: 'bi-square' },
        { id: 'Circle', label: 'Circle (C)', icon: 'bi-circle' },
        { id: 'Line', label: 'Line (L)', icon: 'bi-dash-lg' },
        { id: 'Text', label: 'Text (T)', icon: 'bi-fonts' },
        { id: 'Erase', label: 'Erase (E)', icon: 'bi-eraser-fill' },
    ];

    const colors = ['#212529', '#0d6efd', '#198754', '#dc3545', '#ffc107', '#ffffff'];

    const setCanvasRef = (node) => {
        canvasRef.current = node;
        if (node) setCanvasMounted(true);
    };

    // Save current canvas state to Undo Stack
    const saveState = useCallback(() => {
        if (isPerformingAction.current) return;
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const currentState = JSON.stringify(canvas.toJSON());
        
        // Prevent duplicate consecutive states
        const history = undoStackRef.current;
        if (history.length > 0 && history[history.length - 1] === currentState) {
            return;
        }

        undoStackRef.current.push(currentState);
        redoStackRef.current = []; // Clear redo stack on new action
    }, []);

    // Initialize Canvas
    useEffect(() => {
        if (!canvasMounted || !canvasRef.current || !containerRef.current) return;
        if (fabricCanvasRef.current) return;

        const width = containerRef.current.clientWidth || 800;
        const height = containerRef.current.clientHeight || 450;

        const canvas = new fabric.Canvas(canvasRef.current, {
            width,
            height,
            backgroundColor: '#ffffff',
            isDrawingMode: activeTool === 'Pen',
        });

        const pencil = new fabric.PencilBrush(canvas);
        pencil.color = activeColor;
        pencil.width = strokeWidth;
        canvas.freeDrawingBrush = pencil;

        fabricCanvasRef.current = canvas;

        // Save initial blank state
        setTimeout(() => {
            saveState();
        }, 100);

        // Track changes for history
        canvas.on('object:added', saveState);
        canvas.on('object:modified', saveState);
        canvas.on('object:removed', saveState);
        canvas.on('path:created', saveState);

        const handleResize = () => {
            if (fabricCanvasRef.current && containerRef.current) {
                fabricCanvasRef.current.setDimensions({
                    width: containerRef.current.clientWidth,
                    height: containerRef.current.clientHeight,
                });
                fabricCanvasRef.current.renderAll();
            }
        };

        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('resize', handleResize);
            canvas.off('object:added', saveState);
            canvas.off('object:modified', saveState);
            canvas.off('object:removed', saveState);
            canvas.off('path:created', saveState);
            canvas.dispose();
            fabricCanvasRef.current = null;
        };
    }, [canvasMounted, saveState]);

    // Undo Execution
    const handleUndo = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || undoStackRef.current.length <= 1) {
            toast.error("Nothing more to undo");
            return;
        }

        isPerformingAction.current = true;
        
        // Pop current state and push to redo stack
        const currentState = undoStackRef.current.pop();
        redoStackRef.current.push(currentState);

        // Get previous state
        const previousState = undoStackRef.current[undoStackRef.current.length - 1];

        canvas.loadFromJSON(previousState).then(() => {
            canvas.renderAll();
            isPerformingAction.current = false;
        }).catch((err) => {
            console.error("Undo error:", err);
            isPerformingAction.current = false;
        });
    }, []);

    // Redo Execution
    const handleRedo = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas || redoStackRef.current.length === 0) {
            toast.error("Nothing more to redo");
            return;
        }

        isPerformingAction.current = true;

        const nextState = redoStackRef.current.pop();
        undoStackRef.current.push(nextState);

        canvas.loadFromJSON(nextState).then(() => {
            canvas.renderAll();
            isPerformingAction.current = false;
        }).catch((err) => {
            console.error("Redo error:", err);
            isPerformingAction.current = false;
        });
    }, []);

    // Tool switching
    useEffect(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        if (activeTool === 'Pen') {
            canvas.isDrawingMode = true;
            if (!canvas.freeDrawingBrush) {
                canvas.freeDrawingBrush = new fabric.PencilBrush(canvas);
            }
            canvas.freeDrawingBrush.color = activeColor;
            canvas.freeDrawingBrush.width = Number(strokeWidth);
        } else {
            canvas.isDrawingMode = false;
        }

        if (activeTool === 'Erase') {
            const activeObj = canvas.getActiveObject();
            if (activeObj) {
                canvas.remove(activeObj);
                canvas.discardActiveObject();
                canvas.renderAll();
                saveState();
            }
        }
    }, [activeTool, activeColor, strokeWidth, saveState]);

    // Delete selected object
    const handleDeleteSelected = useCallback(() => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;
        const activeObjects = canvas.getActiveObjects();
        if (activeObjects.length) {
            activeObjects.forEach((obj) => canvas.remove(obj));
            canvas.discardActiveObject();
            canvas.renderAll();
            saveState();
        }
    }, [saveState]);

    // Shape creator
    const addShape = (shapeType) => {
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        canvas.isDrawingMode = false;
        setActiveTool('Select');

        let shape;
        const width = canvas.getWidth();
        const height = canvas.getHeight();
        const posX = width / 2;
        const posY = height / 2;

        if (shapeType === 'Rectangle') {
            shape = new fabric.Rect({
                left: posX - 60,
                top: posY - 50,
                fill: 'transparent',
                stroke: activeColor,
                strokeWidth: strokeWidth,
                width: 120,
                height: 100,
            });
        } else if (shapeType === 'Circle') {
            shape = new fabric.Circle({
                left: posX - 40,
                top: posY - 40,
                fill: 'transparent',
                stroke: activeColor,
                strokeWidth: strokeWidth,
                radius: 40,
            });
        } else if (shapeType === 'Line') {
            shape = new fabric.Line([posX - 75, posY, posX + 75, posY], {
                stroke: activeColor,
                strokeWidth: strokeWidth,
            });
        } else if (shapeType === 'Text') {
            shape = new fabric.IText('1200mm', {
                left: posX - 40,
                top: posY,
                fontFamily: 'Arial',
                fill: activeColor,
                fontSize: 22,
            });
        }

        if (shape) {
            canvas.add(shape);
            canvas.setActiveObject(shape);
            canvas.renderAll();
            saveState();
        }
    };

    const handleToolSelect = (toolId) => {
        setActiveTool(toolId);
        if (['Rectangle', 'Circle', 'Line', 'Text'].includes(toolId)) {
            addShape(toolId);
        }
    };

    // Keyboard Shortcuts setup
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;

            const key = e.key.toLowerCase();
            if ((e.ctrlKey || e.metaKey) && key === 'z') {
                e.preventDefault();
                if (e.shiftKey) handleRedo();
                else handleUndo();
            } else if ((e.ctrlKey || e.metaKey) && key === 'y') {
                e.preventDefault();
                handleRedo();
            } else if (key === 'v') {
                handleToolSelect('Select');
            } else if (key === 'p') {
                handleToolSelect('Pen');
            } else if (key === 'r') {
                addShape('Rectangle');
            } else if (key === 'c') {
                addShape('Circle');
            } else if (key === 'l') {
                addShape('Line');
            } else if (key === 't') {
                addShape('Text');
            } else if (key === 'e') {
                handleToolSelect('Erase');
            } else if (e.key === 'Delete' || e.key === 'Backspace') {
                handleDeleteSelected();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [handleUndo, handleRedo, handleDeleteSelected]);

    const handleColorChange = (color) => {
        setActiveColor(color);
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        if (canvas.freeDrawingBrush) {
            canvas.freeDrawingBrush.color = color;
        }

        const activeObj = canvas.getActiveObject();
        if (activeObj) {
            if (activeObj.type === 'i-text') {
                activeObj.set({ fill: color });
            } else {
                activeObj.set({ stroke: color });
            }
            canvas.renderAll();
            saveState();
        }
    };

    const handleImageUpload = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = async (event) => {
            const dataUrl = event.target?.result;
            const canvas = fabricCanvasRef.current;
            if (!canvas || typeof dataUrl !== 'string') return;

            try {
                const imgElement = document.createElement('img');
                imgElement.src = dataUrl;

                imgElement.onload = () => {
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
                    canvas.renderAll();
                    saveState();
                    toast.success('Image loaded onto canvas!');
                };
            } catch (err) {
                console.error(err);
                toast.error('Failed to load image.');
            }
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
        toast.success('Canvas cleared.');
    };

    const handleSaveSketch = async (stage) => {
        if (!orderId) return toast.error('No job selected');
        const canvas = fabricCanvasRef.current;
        if (!canvas) return;

        const toastId = toast.loading(`Saving sketch...`);
        setSaving(true);

        try {
            const dataUrl = canvas.toDataURL({ format: 'png', quality: 1 });
            const res = await fetch(dataUrl);
            const blob = await res.blob();
            const file = new File([blob], `sketch_${orderId}_${Date.now()}.png`, { type: 'image/png' });

            const formData = new FormData();
            formData.append('file', file);
            formData.append('type', stage);

            await api.post(`/jobs/${orderId}/media`, formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });

            toast.success('Sketch saved successfully!', { id: toastId });
            if (onUpdate) onUpdate();
        } catch (error) {
            console.error(error);
            toast.error('Failed to save sketch', { id: toastId });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="card border-0 shadow-sm p-3 p-sm-4 mb-4">
            {/* Header */}
            <div className="mb-3 d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div>
                    <h6 className="fw-bold mb-1 fs-6">Drawing & Markup Workbench</h6>
                    <p className="text-muted small mb-0">Draw, measure, annotate blueprints or photos, and attach to work records.</p>
                </div>
                <div>
                    <input type="file" ref={fileInputRef} onChange={handleImageUpload} accept="image/*" style={{ display: 'none' }} />
                    <button className="btn btn-sm btn-outline-primary fw-bold d-flex align-items-center gap-1 shadow-sm" onClick={() => fileInputRef.current?.click()}>
                        <i className="bi bi-file-earmark-image"></i> Upload Background Image
                    </button>
                </div>
            </div>

            {/* Toolbar & Actions */}
            <div className="d-flex align-items-center justify-content-between mb-2 bg-white p-2 rounded-3 shadow-sm border overflow-auto gap-2">
                {/* Drawing tools */}
                <div className="d-flex gap-1 flex-wrap">
                    {tools.map((tool) => (
                        <button
                            key={tool.id}
                            className={`btn btn-sm d-flex align-items-center gap-1 fw-bold ${activeTool === tool.id ? 'btn-primary' : 'btn-light text-muted border-0'}`}
                            onClick={() => handleToolSelect(tool.id)}
                        >
                            <i className={`bi ${tool.icon}`}></i>
                            <span>{tool.label}</span>
                        </button>
                    ))}
                </div>

                {/* History & Clear controls */}
                <div className="border-start ps-2 d-flex gap-1 align-items-center">
                    <button className="btn btn-sm btn-light border text-secondary" title="Undo (Ctrl+Z)" onClick={handleUndo}>
                        <i className="bi bi-arrow-counterclockwise me-1"></i> Undo
                    </button>
                    <button className="btn btn-sm btn-light border text-secondary" title="Redo (Ctrl+Y)" onClick={handleRedo}>
                        <i className="bi bi-arrow-clockwise me-1"></i> Redo
                    </button>
                    <button className="btn btn-sm btn-outline-danger" title="Delete Selected (Delete/Backspace)" onClick={handleDeleteSelected}>
                        <i className="bi bi-trash"></i>
                    </button>
                    <button className="btn btn-sm btn-danger fw-bold" title="Clear Canvas" onClick={() => setShowClearModal(true)}>
                        Clear All
                    </button>
                </div>
            </div>

            {/* Color & Stroke Bar */}
            <div className="d-flex justify-content-between align-items-center mb-3 px-3 bg-light p-2 rounded-3 border flex-wrap gap-2">
                <div className="d-flex align-items-center gap-2">
                    <span className="text-muted small fw-bold">COLOR:</span>
                    <div className="d-flex gap-2">
                        {colors.map((c) => (
                            <div
                                key={c}
                                onClick={() => handleColorChange(c)}
                                style={{
                                    width: '24px',
                                    height: '24px',
                                    backgroundColor: c,
                                    borderRadius: '50%',
                                    border: activeColor === c ? '2px solid #0d6efd' : '1px solid #ccc',
                                    transform: activeColor === c ? 'scale(1.15)' : 'none',
                                    transition: 'all 0.15s ease-in-out',
                                    cursor: 'pointer',
                                }}
                            />
                        ))}
                    </div>
                </div>

                <div className="d-flex align-items-center gap-2">
                    <span className="text-muted small fw-bold">STROKE ({strokeWidth}px):</span>
                    <input
                        type="range"
                        className="form-range"
                        min="1"
                        max="15"
                        value={strokeWidth}
                        onChange={(e) => setStrokeWidth(parseInt(e.target.value))}
                        style={{ width: '120px' }}
                    />
                </div>
            </div>

            {/* Canvas */}
            <div ref={containerRef} className="bg-white rounded-4 border mb-4 shadow-sm overflow-hidden" style={{ width: '100%', height: '52vh', position: 'relative' }}>
                <canvas ref={setCanvasRef} />
            </div>

            {/* Save Options */}
            <div className="d-flex flex-column flex-sm-row gap-2">
                <button onClick={() => handleSaveSketch('before')} disabled={!orderId || saving} className="btn flex-fill py-3 fw-bold text-white shadow border-0" style={{ backgroundColor: '#2b3b6c', borderRadius: '12px' }}>
                    {saving ? <span className="spinner-border spinner-border-sm me-2"></span> : <i className="bi bi-cloud-arrow-up-fill me-2"></i>}
                    Save to Before Work
                </button>
                <button onClick={() => handleSaveSketch('during')} disabled={!orderId || saving} className="btn flex-fill py-3 fw-bold text-white shadow border-0" style={{ backgroundColor: '#0d6efd', borderRadius: '12px' }}>
                    {saving ? <span className="spinner-border spinner-border-sm me-2"></span> : <i className="bi bi-cloud-arrow-up-fill me-2"></i>}
                    Save to During Work
                </button>
            </div>

            {/* Clear Modal Confirmation */}
            {showClearModal && (
                <div className="modal d-block tab-index-1 bg-dark bg-opacity-50" style={{ zIndex: 1050 }}>
                    <div className="modal-dialog modal-dialog-centered modal-sm">
                        <div className="modal-content border-0 shadow">
                            <div className="modal-body text-center p-4">
                                <i className="bi bi-exclamation-triangle text-warning display-4 mb-2"></i>
                                <h6 className="fw-bold mb-2">Clear Canvas?</h6>
                                <p className="text-muted small mb-3">Are you sure you want to erase everything? This action will reset history.</p>
                                <div className="d-flex gap-2 justify-content-center">
                                    <button className="btn btn-sm btn-light px-3" onClick={() => setShowClearModal(false)}>
                                        Cancel
                                    </button>
                                    <button className="btn btn-sm btn-danger px-3" onClick={confirmClearCanvas}>
                                        Clear All
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default DrawingTab;