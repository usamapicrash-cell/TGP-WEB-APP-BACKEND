import React, { useState, useRef, useEffect, useCallback } from 'react';
import * as fabric from 'fabric';
import api from '../../../../api/axios';
import { toast } from 'react-hot-toast';
import { TabStyles, SectionCard, NAVY } from '../../../../components/TabKit';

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
        { id: 'Select', label: 'Select (V)', short: 'Select', icon: 'bi-cursor-fill' },
        { id: 'Pen', label: 'Draw (P)', short: 'Draw', icon: 'bi-pencil-fill' },
        { id: 'Rectangle', label: 'Box (R)', short: 'Box', icon: 'bi-square' },
        { id: 'Circle', label: 'Circle (C)', short: 'Circle', icon: 'bi-circle' },
        { id: 'Line', label: 'Line (L)', short: 'Line', icon: 'bi-dash-lg' },
        { id: 'Text', label: 'Text (T)', short: 'Text', icon: 'bi-fonts' },
        { id: 'Erase', label: 'Erase (E)', short: 'Erase', icon: 'bi-eraser-fill' },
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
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
        // eslint-disable-next-line react-hooks/exhaustive-deps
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
        <div className="animate__animated animate__fadeIn">
            <TabStyles />
            <style>{`
                .dw-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 8px; background: #f8fafc; border: 1px solid #eef1f5; border-radius: 14px; }
                .dw-group { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
                .dw-tool {
                    height: 34px; padding: 0 11px; border: 0; border-radius: 10px; background: transparent; color: #64748b;
                    display: inline-flex; align-items: center; gap: 6px; font-size: .78rem; font-weight: 600; cursor: pointer; transition: all .15s ease;
                }
                .dw-tool:hover { background: #eaeef5; color: #1e293b; }
                .dw-tool.active { background: ${NAVY}; color: #fff; box-shadow: 0 3px 8px rgba(43,58,103,.3); }
                .dw-sep { width: 1px; align-self: stretch; background: #e3e8f0; margin: 4px 6px; }
                .dw-sub { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px; padding: 10px 14px; border: 1px solid #eef1f5; border-radius: 14px; margin-top: 10px; }
                .dw-label { font-size: .66rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #8793a6; }
                .dw-swatch { width: 24px; height: 24px; border-radius: 50%; border: 1px solid #d5dce8; cursor: pointer; transition: transform .15s ease, box-shadow .15s ease; }
                .dw-swatch:hover { transform: scale(1.1); }
                .dw-swatch.active { box-shadow: 0 0 0 2px #fff, 0 0 0 4px ${NAVY}; }
                .dw-canvas {
                    position: relative; width: 100%; height: 52vh; margin-top: 12px; overflow: hidden; border: 1px solid #e3e8f0; border-radius: 14px;
                    background-color: #fff; background-image: radial-gradient(#e7ebf2 1px, transparent 1px); background-size: 18px 18px;
                }
                .dw-save-row { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; }
                .dw-save-row .tk-btn { flex: 1 1 220px; height: 46px; font-size: .88rem; }
                .dw-backdrop { position: fixed; inset: 0; z-index: 1050; background: rgba(15,23,42,.5); display: flex; align-items: center; justify-content: center; padding: 16px; }
                .dw-modal { width: 100%; max-width: 340px; background: #fff; border-radius: 18px; padding: 24px; text-align: center; box-shadow: 0 20px 50px rgba(0,0,0,.25); }
                .dw-modal-icon { width: 54px; height: 54px; border-radius: 50%; background: #fff3d6; color: #b7791f; display: inline-flex; align-items: center; justify-content: center; font-size: 1.5rem; margin-bottom: 10px; }
                @media (max-width: 767.98px) { .dw-tool .dw-tool-text { display: none; } .dw-tool { padding: 0 10px; } }
            `}</style>

            <SectionCard
                icon="bi-vector-pen"
                title="Drawing & Markup Workbench"
                subtitle="Draw, measure and annotate blueprints or photos, then attach them to the work records."
                action={
                    <>
                        <input type="file" ref={fileInputRef} onChange={handleImageUpload} accept="image/*" style={{ display: 'none' }} />
                        <button type="button" className="tk-btn tk-btn-outline" onClick={() => fileInputRef.current?.click()}>
                            <i className="bi bi-file-earmark-image"></i> Upload Background Image
                        </button>
                    </>
                }
            >
                {/* Toolbar */}
                <div className="dw-toolbar">
                    <div className="dw-group">
                        {tools.map((tool) => (
                            <button
                                key={tool.id}
                                type="button"
                                title={tool.label}
                                className={`dw-tool ${activeTool === tool.id ? 'active' : ''}`}
                                onClick={() => handleToolSelect(tool.id)}
                            >
                                <i className={`bi ${tool.icon}`}></i>
                                <span className="dw-tool-text">{tool.short}</span>
                            </button>
                        ))}
                    </div>

                    <div className="dw-group">
                        <button type="button" className="tk-icon-btn" title="Undo (Ctrl+Z)" onClick={handleUndo}>
                            <i className="bi bi-arrow-counterclockwise"></i>
                        </button>
                        <button type="button" className="tk-icon-btn" title="Redo (Ctrl+Y)" onClick={handleRedo}>
                            <i className="bi bi-arrow-clockwise"></i>
                        </button>
                        <span className="dw-sep" />
                        <button type="button" className="tk-icon-btn danger" title="Delete Selected (Delete/Backspace)" onClick={handleDeleteSelected}>
                            <i className="bi bi-trash"></i>
                        </button>
                        <button type="button" className="tk-btn tk-btn-outline tk-btn-sm" title="Clear Canvas" onClick={() => setShowClearModal(true)} style={{ color: '#d52b1e' }}>
                            Clear All
                        </button>
                    </div>
                </div>

                {/* Color & Stroke */}
                <div className="dw-sub">
                    <div className="d-flex align-items-center gap-3">
                        <span className="dw-label">Color</span>
                        <div className="d-flex gap-2">
                            {colors.map((c) => (
                                <div
                                    key={c}
                                    className={`dw-swatch ${activeColor === c ? 'active' : ''}`}
                                    style={{ backgroundColor: c }}
                                    onClick={() => handleColorChange(c)}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="d-flex align-items-center gap-3">
                        <span className="dw-label">Stroke · {strokeWidth}px</span>
                        <input
                            type="range"
                            className="form-range"
                            min="1"
                            max="15"
                            value={strokeWidth}
                            onChange={(e) => setStrokeWidth(parseInt(e.target.value))}
                            style={{ width: '140px' }}
                        />
                    </div>
                </div>

                {/* Canvas */}
                <div ref={containerRef} className="dw-canvas">
                    <canvas ref={setCanvasRef} />
                </div>

                {/* Save */}
                <div className="dw-save-row">
                    <button type="button" onClick={() => handleSaveSketch('before')} disabled={!orderId || saving} className="tk-btn tk-btn-primary">
                        {saving ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-cloud-arrow-up-fill"></i>}
                        Save to Before Work
                    </button>
                    <button type="button" onClick={() => handleSaveSketch('during')} disabled={!orderId || saving} className="tk-btn tk-btn-outline">
                        {saving ? <span className="spinner-border spinner-border-sm"></span> : <i className="bi bi-cloud-arrow-up-fill"></i>}
                        Save to During Work
                    </button>
                </div>
            </SectionCard>

            {/* Clear confirmation */}
            {showClearModal && (
                <div className="dw-backdrop" onClick={() => setShowClearModal(false)}>
                    <div className="dw-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="dw-modal-icon"><i className="bi bi-exclamation-triangle"></i></div>
                        <h6 className="fw-bold mb-2">Clear Canvas?</h6>
                        <p className="text-muted small mb-4">Are you sure you want to erase everything? This action will reset history.</p>
                        <div className="d-flex gap-2 justify-content-center">
                            <button type="button" className="tk-btn tk-btn-outline" onClick={() => setShowClearModal(false)}>Cancel</button>
                            <button type="button" className="tk-btn tk-btn-danger" onClick={confirmClearCanvas}>Clear All</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default DrawingTab;