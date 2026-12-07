
import React, { useState, useMemo, useRef } from 'react';
import { MaintenanceEntry, Equipment, MaintenanceAction, CostoRealIntervencion } from '../types';
import { Search, Calendar, Save, Trash2, ArrowRight, FileText, User, Clock, AlertTriangle, X, Edit2, Check, Wrench, MessageSquare, Activity, MapPin, Filter, ClipboardCheck, Download, CheckCircle, Loader2, BarChart3, FolderDown, Calculator } from 'lucide-react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { supabase } from '../supabase';
import { exportEquipmentInterventionsPDF } from '../utils/interventionsReport';
import { getCostoRealForEntries } from '../utils/realCostHelper';
import { OperativeCostModal } from './OperativeCostModal';

interface HistoryViewProps {
  entries: MaintenanceEntry[];
  refreshData: () => Promise<void>;
  equipment: Equipment[];
}





const HistoryView: React.FC<HistoryViewProps> = ({ entries, refreshData, equipment }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [workshopFilter, setWorkshopFilter] = useState<'all' | 'pesados' | 'camiones' | 'livianos' | 'contenedores' | 'alquilados'>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  
  const [showActionsModal, setShowActionsModal] = useState(false);
  const [selectedEntryForActions, setSelectedEntryForActions] = useState<MaintenanceEntry | null>(null);

  const [showExportSummaryChoice, setShowExportSummaryChoice] = useState(false);
  const [showCostModal, setShowCostModal] = useState(false);
  const [entryForCostModal, setEntryForCostModal] = useState<MaintenanceEntry | null>(null);
  const [exportingPdfId, setExportingPdfId] = useState<string | null>(null);
  const [pdfExportError, setPdfExportError] = useState<string | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);

  const handleExportCarpetaPDF = async (entry: MaintenanceEntry) => {
    setPdfExportError(null);
    setExportingPdfId(entry.id);
    try {
      await exportEquipmentInterventionsPDF(entry, equipment);
    } catch (err: any) {
      setPdfExportError(err?.message || 'Error al generar la Carpeta de Arrastre en PDF.');
    } finally {
      setExportingPdfId(null);
    }
  };
  
  const today = new Date().toLocaleDateString('en-CA'); 
  const MAINTENANCE_GOAL = 90;

  const getGoalStatus = (fechaIngreso: string, fechaSalida?: string) => {
    const start = new Date(fechaIngreso + 'T00:00:00');
    const end = fechaSalida ? new Date(fechaSalida + 'T00:00:00') : new Date();
    end.setHours(0, 0, 0, 0);
    
    const daysElapsed = Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    const remaining = MAINTENANCE_GOAL - daysElapsed;
    
    let color = 'text-green-600';
    let bgColor = 'bg-green-50';
    let label = 'días restantes';
    
    if (remaining < 0) {
      color = 'text-red-600';
      bgColor = 'bg-red-50';
      label = 'días excedidos';
    } else if (remaining <= 15) {
      color = 'text-orange-500';
      bgColor = 'bg-orange-50';
    }
    
    return { remaining: Math.abs(remaining), color, bgColor, label, isExceeded: remaining < 0 };
  };

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [newActionText, setNewActionText] = useState('');
  const [newActionResponsable, setNewActionResponsable] = useState('');
  const [newActionDate, setNewActionDate] = useState(today);

  const [editingActionId, setEditingActionId] = useState<string | null>(null);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [editActionData, setEditActionData] = useState<{
    descripcion: string;
    responsable: string;
    fecha_accion: string;
  }>({ descripcion: '', responsable: '', fecha_accion: '' });

  const [editEntryData, setEditEntryData] = useState<{
    obra_asignada: string;
    informe_fallas: string;
    fecha_ingreso: string;
    fecha_salida: string;
    observaciones: string;
  }>({ obra_asignada: '', informe_fallas: '', fecha_ingreso: '', fecha_salida: '', observaciones: '' });

  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [tempComment, setTempComment] = useState('');

  const repuestoKeywords = ['pedido', 'repuesto', 'terceros', 'compra', 'adquisición', 'pendiente', 'insumo', 'falta'];
  const testingKeywords = ['prueba', 'probar', 'prueva'];



  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  };

  const getDiffDays = (d1: string, d2: string) => {
    if (!d1 || !d2) return 0;
    const start = new Date(d1 + 'T00:00:00');
    const end = new Date(d2 + 'T00:00:00');
    if (isNaN(start.getTime()) || isNaN(end.getTime())) return 0;
    const diffTime = end.getTime() - start.getTime();
    return Math.max(0, Math.floor(diffTime / (1000 * 60 * 60 * 24)));
  };

  const calculateLoss = (days: number, eq?: Equipment) => {
    if (!eq) return 0;
    return (days / 30) * 0.0325 * (eq.demerito || 0.8) * 0.5 * (eq.valor_nuevo || 0);
  };

  const formatCurrencyAbbr = (value: number) => {
    return `USD ${Math.round(value || 0).toLocaleString('de-DE')}`;
  };

  const getWorkshopStatus = (entry: MaintenanceEntry) => {
    const estado = entry.estado || 'REPARACION';
    const isOperative = estado === 'OPERATIVO';
    const isWaitingParts = estado === 'COMPRAS';
    const isTesting = estado === 'PRUEBA';
    const isInRepair = estado === 'REPARACION';

    const repairDays = Number(entry.estadia_reparacion || 0);
    const partsDays = Number(entry.estadia_compras || 0);
    const testingDays = Number(entry.estadia_prueba || 0);

    const endDateStr = isOperative ? (entry.fecha_salida || today) : today;
    const totalDays = getDiffDays(entry.fecha_ingreso, endDateStr);

    return { 
      isOperative, isWaitingParts, isTesting, isInRepair, 
      endDate: endDateStr, totalDays,
      breakdown: { repairDays, partsDays, testingDays }
    };
  };

  const getStayBreakdown = (entry: MaintenanceEntry) => {
    return { 
      repairDays: Number(entry.estadia_reparacion || 0), 
      testingDays: Number(entry.estadia_prueba || 0), 
      partsDays: Number(entry.estadia_compras || 0) 
    };
  };

  const getWorkshopType = (entry: MaintenanceEntry) => {
    const eq = equipment.find(e => e.id === entry.equipo_id);
    const id = entry.equipo_id.toUpperCase().trim();
    const desc = ((eq?.tipo || '') + ' ' + (eq?.marca || '') + ' ' + (eq?.modelo || '')).toLowerCase();
    
    if (id.startsWith('X')) return 'contenedores';
    if (id.startsWith('E')) return 'pesados';
    if (id.startsWith('A')) return 'camiones';
    if (id.startsWith('G')) return 'livianos';
    if (id.startsWith('Q')) return 'alquilados';
    if (id.startsWith('V')) {
      if (desc.includes('camión') || desc.includes('camion') || desc.includes('colectivo') || desc.includes('bus')) {
        return 'camiones';
      }
      return 'livianos';
    }
    return 'otros';
  };

  const filteredEntries = useMemo(() => {
    let result = (entries || []).filter(entry => getWorkshopStatus(entry).isOperative);

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      result = result.filter(entry => {
        const eq = equipment.find(e => e.id === entry.equipo_id);
        return (
          entry.equipo_id?.toLowerCase().includes(term) ||
          entry.informe_fallas?.toLowerCase().includes(term) ||
          (entry.obra_asignada || '').toLowerCase().includes(term) ||
          eq?.tipo?.toLowerCase().includes(term) ||
          eq?.marca?.toLowerCase().includes(term) ||
          (entry.acciones_taller || []).some(action => 
            action.descripcion?.toLowerCase().includes(term) ||
            action.responsable?.toLowerCase().includes(term)
          )
        );
      });
    }

    if (workshopFilter !== 'all') {
      result = result.filter(entry => getWorkshopType(entry) === workshopFilter);
    }

    if (startDate) {
      result = result.filter(entry => entry.fecha_salida && entry.fecha_salida >= startDate);
    }

    if (endDate) {
      result = result.filter(entry => entry.fecha_salida && entry.fecha_salida <= endDate);
    }

    return result;
  }, [entries, searchTerm, workshopFilter, equipment, startDate, endDate]);

  const handleExportPDF = () => {
    const doc = new jsPDF('landscape');
    const todayStr = new Date().toLocaleDateString('en-CA');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(30, 41, 59);
    doc.text('Informe de Situación Actual de Taller - GEyT', 14, 20);
    
    doc.setFontSize(9);
    doc.setFont('helvetica', 'normal');
    doc.text(`Fecha de Emisión: ${new Date().toLocaleDateString('es-AR')}`, 283, 20, { align: 'right' });

    // --- Filtros Aplicados ---
    const workshopMap: Record<string, string> = {
      all: 'Todos',
      pesados: 'Pesados',
      camiones: 'Camiones',
      livianos: 'Livianos',
      contenedores: 'Contenedores',
      alquilados: 'Equipos Alquilados'
    };
    let filterText = `Taller: ${workshopMap[workshopFilter] || (workshopFilter.charAt(0).toUpperCase() + workshopFilter.slice(1))}`;
    if (searchTerm) filterText += ` | Búsqueda: "${searchTerm}"`;
    if (startDate || endDate) {
      const from = startDate ? formatDateDisplay(startDate) : '...';
      const to = endDate ? formatDateDisplay(endDate) : '...';
      filterText += ` | Periodo: ${from} al ${to}`;
    }
    
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Filtros aplicados: ${filterText}`, 14, 26);
    
    let startY = 35;

    filteredEntries.forEach((entry, index) => {
      const eq = equipment.find(e => e.id === entry.equipo_id);
      const { isOperative, totalDays } = getWorkshopStatus(entry);
      const loss = calculateLoss(totalDays, eq);

      let headerBg = [220, 252, 231]; 

      doc.setFillColor(headerBg[0], headerBg[1], headerBg[2]);
      doc.rect(14, startY, 269, 28, 'F');
      doc.setDrawColor(200, 200, 200);
      doc.rect(14, startY, 269, 28, 'S');
      
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      
      const statusLabel = 'OPERATIVO';
      const estSalida = entry.fecha_salida ? formatDateDisplay(entry.fecha_salida) : 'N/A';
      
      const headerText = `INTERNO: ${entry.equipo_id} | MARCA: ${eq?.marca || ''} ${eq?.modelo || ''} | AÑO: ${eq?.year || 'N/D'} | Hs/Km de arrastre: ${eq?.horas?.toLocaleString('de-DE') || '0'} | SALIDA REAL: ${formatDateDisplay(getWorkshopStatus(entry).endDate || '')}`;
      doc.text(headerText, 18, startY + 7);

      // Goal display in PDF header
      const goalStatus = getGoalStatus(entry.fecha_ingreso, entry.fecha_salida);
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text(`OBJETIVO: ${MAINTENANCE_GOAL} DÍAS`, 280, startY + 7, { align: 'right' });
      
      if (goalStatus.isExceeded) {
        doc.setTextColor(153, 27, 27); // Red
      } else if (goalStatus.remaining <= 15) {
        doc.setTextColor(180, 83, 9); // Orange
      } else {
        doc.setTextColor(21, 128, 61); // Green
      }
      doc.text(`${goalStatus.remaining} ${goalStatus.label.toUpperCase()}`, 280, startY + 13, { align: 'right' });
      
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`INGRESO: ${formatDateDisplay(entry.fecha_ingreso)} | ESTADO: ${statusLabel} | ESTADÍA TOTAL: ${totalDays} días`, 18, startY + 13);

      const breakdown = getStayBreakdown(entry);
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`DESGLOSE: Reparación: ${breakdown.repairDays}d | Prueba: ${breakdown.testingDays}d | Compras: ${breakdown.partsDays}d`, 18, startY + 18);
      
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(153, 27, 27); 
      doc.text(`PÉRDIDA DE FACTURACIÓN ESTIMADA: ${formatCurrencyAbbr(loss)}`, 18, startY + 23);
      
      startY += 38;

      doc.setFontSize(8.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text('MOTIVO DE INGRESO AL TALLER:', 14, startY);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      const prelimText = entry.informe_fallas || 'Sin información registrada.';
      const splitPrelim = doc.splitTextToSize(prelimText, 260);
      doc.text(splitPrelim, 14, startY + 5);
      
      startY += (splitPrelim.length * 5) + 6;

      const actions = (entry.acciones_taller || []).filter(a => a.responsable !== 'Sistema');
      const tableData: any[] = actions.map((action, idx) => {
        const currentActionDate = action.fecha_accion;
        const nextAction = actions[idx + 1];
        let endDateCalc = todayStr;
        if (nextAction) {
          endDateCalc = nextAction.fecha_accion;
        } else {
          endDateCalc = isOperative ? currentActionDate : todayStr;
        }

        const durationStage = getDiffDays(currentActionDate, endDateCalc);
        const accumulated = getDiffDays(entry.fecha_ingreso, endDateCalc);

        return [
          formatDateDisplay(action.fecha_accion),
          action.descripcion,
          action.responsable || '-',
          `${durationStage} d.`,
          `${accumulated} d.`
        ];
      });

      if (entry.observaciones && entry.observaciones.trim() !== "") {
        tableData.push([
          { 
            content: `OBSERVACIONES: ${entry.observaciones}`, 
            colSpan: 5, 
            styles: { 
              fontStyle: 'italic', 
              fillColor: [248, 250, 252], 
              textColor: [100, 116, 139],
              fontSize: 7
            } 
          }
        ]);
      }

      autoTable(doc, {
        startY: startY,
        head: [['Fecha', 'Acción Realizada', 'Responsable', 'Duración Etapa', 'Estadía Acum.']],
        body: tableData,
        theme: 'grid',
        headStyles: { fillColor: [51, 65, 85], fontSize: 7.5 },
        styles: { fontSize: 7.5, cellPadding: 2 }
      });

      startY = (doc as any).lastAutoTable.finalY + 8;
      if (startY > 165 && index < filteredEntries.length - 1) {
        doc.addPage();
        startY = 20;
      }
    });

    const fileName = `Operativos_${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}`;
    
    // Add page numbering
    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`Página ${i} de ${pageCount}`, doc.internal.pageSize.getWidth() / 2, doc.internal.pageSize.getHeight() - 10, { align: 'center' });
    }

    doc.save(`${fileName}.pdf`);
  };

  const handleExportManagementSummary = () => {
    setShowExportSummaryChoice(true);
  };

  const getManagementSummaryData = () => {
    // Grouping logic
    const months: { [key: string]: any } = {};
    const monthNames = [
      'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
      'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
    ];

    filteredEntries.forEach(entry => {
      if (!entry.fecha_salida) return;
      const date = new Date(entry.fecha_salida + 'T00:00:00');
      const monthKey = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}`;
      const monthLabel = `${monthNames[date.getMonth()]} ${date.getFullYear()}`;

      if (!months[monthKey]) {
        months[monthKey] = {
          label: monthLabel,
          workshops: {
            pesados: { entries: [], billing: 0 },
            camiones: { entries: [], billing: 0 },
            livianos: { entries: [], billing: 0 },
            contenedores: { entries: [], billing: 0 },
            alquilados: { entries: [], billing: 0 }
          },
          monthTotalBilling: 0
        };
      }

      const eq = equipment.find(e => e.id === entry.equipo_id);
      const id = entry.equipo_id.toUpperCase().trim();
      const type = (eq?.tipo || '').toLowerCase();
      
      let workshopKey: 'pesados' | 'camiones' | 'livianos' | 'contenedores' | 'alquilados' | null = null;
      if (id.startsWith('X')) {
        workshopKey = 'contenedores';
      } else if (id.startsWith('E')) {
        workshopKey = 'pesados';
      } else if (id.startsWith('A')) {
        workshopKey = 'camiones';
      } else if (id.startsWith('G')) {
        workshopKey = 'livianos';
      } else if (id.startsWith('Q')) {
        workshopKey = 'alquilados';
      } else if (id.startsWith('V')) {
        if (type.includes('camión') || type.includes('camion') || type.includes('bus') || type.includes('colectivo')) {
          workshopKey = 'camiones';
        } else {
          workshopKey = 'livianos';
        }
      }

      if (workshopKey) {
        const { totalDays, breakdown } = getWorkshopStatus(entry);
        if (totalDays > 0) {
          // Formula: Valor Nuevo * 0.5 * Demerito * 0.0325
          const demerito = eq?.demerito || 0.8;
          const valorNuevo = eq?.valor_nuevo || 0;
          const billing = valorNuevo * 0.5 * demerito * 0.0325;
          
          months[monthKey].workshops[workshopKey].entries.push({
            entryId: entry.id,
            entryObj: entry,
            interno: entry.equipo_id,
            marcaModelo: `${eq?.marca || ''} ${eq?.modelo || ''}`.trim(),
            uso: eq?.horas || 0,
            year: eq?.year ? String(eq.year) : 'N/D',
            fechaOperativo: entry.fecha_salida,
            billing: billing,
            totalDays: totalDays,
            repairDays: breakdown.repairDays,
            partsDays: breakdown.partsDays,
            testingDays: breakdown.testingDays
          });
          
          months[monthKey].workshops[workshopKey].billing += billing;
          months[monthKey].monthTotalBilling += billing;
        }
      }
    });

    const sortedMonthKeys = Object.keys(months).sort();
    return { months, sortedMonthKeys };
  };

  const handleExportManagementSummaryPDF = () => {
    const { months, sortedMonthKeys } = getManagementSummaryData();
    const doc = new jsPDF('landscape');
    const todayStr = new Date().toLocaleDateString('es-AR');

    const drawHeader = (pageDoc: any) => {
      pageDoc.setFont('helvetica', 'bold');
      pageDoc.setFontSize(18);
      pageDoc.setTextColor(30, 41, 59);
      pageDoc.text('Resumen de Gestión - GEyT', 14, 20);
      
      pageDoc.setFontSize(9);
      pageDoc.setFont('helvetica', 'normal');
      pageDoc.text(`Fecha de Emisión: ${todayStr}`, 283, 20, { align: 'right' });

      // Legend below title
      pageDoc.setFontSize(9);
      pageDoc.setFont('helvetica', 'bold');
      pageDoc.setTextColor(185, 28, 28); // red-700
      pageDoc.text('* Nota: No se computan en este resumen aquellos equipos cuya estadía registrada sea de cero (0) días.', 14, 26);

      // Reset color for subsequent text
      pageDoc.setTextColor(30, 41, 59);
    };

    drawHeader(doc);
    
    let startY = 30;
    let monthsOnPage = 0;
    
    const workshopLabels = {
      pesados: 'Taller Pesados',
      camiones: 'Taller Camiones',
      livianos: 'Taller Livianos',
      contenedores: 'Taller Contenedores',
      alquilados: 'Equipos Alquilados'
    };

    sortedMonthKeys.forEach((key, index) => {
      const monthData = months[key];
      
      // Check if we need a new page before starting a month
      if (startY > 160) {
        doc.addPage();
        drawHeader(doc);
        startY = 30;
        monthsOnPage = 0;
      }

      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      doc.text(monthData.label, 14, startY + 5);
      startY += 10;

      (['pesados', 'camiones', 'livianos', 'contenedores', 'alquilados'] as const).forEach(wKey => {
        const wData = monthData.workshops[wKey];
        if (wData.entries.length === 0) return;

        // Check if we need a new page before a workshop table
        if (startY > 170) {
          doc.addPage();
          drawHeader(doc);
          startY = 30;
          
          doc.setFontSize(14);
          doc.setFont('helvetica', 'bold');
          doc.text(`${monthData.label} (cont.)`, 14, startY + 5);
          startY += 10;
        }

        doc.setFontSize(11);
        doc.setFont('helvetica', 'bold');
        doc.text(workshopLabels[wKey], 14, startY + 5);

        const tableBody = wData.entries.map((e: any) => [
          e.interno,
          e.marcaModelo,
          e.uso,
          e.year,
          e.fechaOperativo,
          e.totalDays,
          e.repairDays,
          e.partsDays,
          e.testingDays,
          formatCurrencyAbbr(e.billing)
        ]);

        autoTable(doc, {
          startY: startY + 8,
          head: [['Interno', 'Marca y Modelo', 'Hs/Km', 'Año', 'Fecha Operativo', 'Estadía', 'Repar.', 'Repue.', 'Prueb.', 'Facturación Disp.']],
          body: tableBody,
          foot: [['SUBTOTAL TALLER', '', '', '', '', '', '', '', '', formatCurrencyAbbr(wData.billing)]],
          theme: 'grid',
          headStyles: { fillColor: [30, 41, 59], fontSize: 7, fontStyle: 'bold' },
          footStyles: { fillColor: [241, 245, 249], textColor: [30, 41, 59], fontSize: 7, fontStyle: 'bold' },
          styles: { fontSize: 6.5, cellPadding: 1.5 },
          columnStyles: {
            0: { fontStyle: 'bold', cellWidth: 22 },
            1: { cellWidth: 'auto' },
            2: { halign: 'center', cellWidth: 15 },
            3: { halign: 'center', cellWidth: 12 },
            4: { halign: 'center', cellWidth: 22 },
            5: { halign: 'center', cellWidth: 14 },
            6: { halign: 'center', cellWidth: 12 },
            7: { halign: 'center', cellWidth: 12 },
            8: { halign: 'center', cellWidth: 12 },
            9: { halign: 'right', cellWidth: 32 }
          }
        });

        startY = (doc as any).lastAutoTable.finalY + 10;
      });

      // Month total
      doc.setFontSize(10);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0, 66, 37); // Verde Inglés (British Racing Green)
      doc.text(`TOTAL MES ${monthData.label}: ${formatCurrencyAbbr(monthData.monthTotalBilling)}`, 14, startY + 5);
      doc.setTextColor(30, 41, 59); // Reset color
      startY += 15;

      monthsOnPage++;
      
      // Limit to 2 months per page
      if (monthsOnPage === 2 && index < sortedMonthKeys.length - 1) {
        doc.addPage();
        drawHeader(doc);
        startY = 30;
        monthsOnPage = 0;
      }
    });

    // --- Final Page: Dashboard Indicators ---
    doc.addPage();
    drawHeader(doc);

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Indicadores Generales (Dashboard)', 14, 40);

    // Calculate Dashboard Stats
    const totalEntries = entries.length;
    let totalStayDaysAcrossAll = 0;
    let totalRepairDays = 0;
    let totalPartsDays = 0;
    let entriesWithStay = 0;

    const todayReport = new Date();
    todayReport.setHours(0, 0, 0, 0);
    const todayStrISO = todayReport.toISOString().split('T')[0];

    let operativeCount = 0;
    let waitingPartsCount = 0;
    let inRepairCount = 0;
    let currentlyInWorkshop = 0;

    const getDiffDays = (d1: string, d2: string) => {
      const start = new Date(d1 + 'T00:00:00');
      const end = new Date(d2 + 'T00:00:00');
      return Math.max(0, Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
    };

    entries.forEach(entry => {
      const estado = entry.estado || 'REPARACION';
      const isCurrentlyOperative = estado === 'OPERATIVO';
      
      const stayDays = getDiffDays(entry.fecha_ingreso, isCurrentlyOperative ? (entry.fecha_salida || todayStrISO) : todayStrISO);

      totalStayDaysAcrossAll += stayDays;

      if (stayDays > 0) {
        entriesWithStay++;
        totalRepairDays += Number(entry.estadia_reparacion || 0);
        totalPartsDays += Number(entry.estadia_compras || 0);
      }

      if (isCurrentlyOperative) {
        operativeCount++;
      } else {
        currentlyInWorkshop++;
        if (estado === 'COMPRAS') {
          waitingPartsCount++;
        } else {
          inRepairCount++;
        }
      }
    });

    const avgStay = totalEntries > 0 ? (totalStayDaysAcrossAll / totalEntries).toFixed(2) : "0.00";
    const avgRepairDays = entriesWithStay > 0 ? (totalRepairDays / entriesWithStay).toFixed(2) : "0.00";
    const avgPartsDays = entriesWithStay > 0 ? (totalPartsDays / entriesWithStay).toFixed(2) : "0.00";

    const dashboardStats = [
      ['Indicador', 'Valor', 'Descripción'],
      ['Estadía Promedio', `${avgStay} días`, 'Suma(estadías) / total ingresos'],
      ['Equipos en Taller', currentlyInWorkshop.toString(), 'Maquinaria fuera de servicio hoy'],
      ['Esperando Repuestos', waitingPartsCount.toString(), 'Equipos con estado "COMPRAS"'],
      ['Promedio en Reparación', `${avgRepairDays} días`, 'Suma(estadía_reparación) / equipos intervenidos'],
      ['Promedio Espera Repuestos', `${avgPartsDays} días`, 'Suma(estadía_compras) / equipos intervenidos'],
      ['Operativos', operativeCount.toString(), 'Equipos con service finalizado']
    ];

    autoTable(doc, {
      startY: 50,
      head: [dashboardStats[0]],
      body: dashboardStats.slice(1),
      theme: 'striped',
      headStyles: { fillColor: [30, 41, 59], fontSize: 10, fontStyle: 'bold' },
      styles: { fontSize: 10, cellPadding: 5 },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 60 },
        1: { fontStyle: 'bold', halign: 'center', cellWidth: 40 },
        2: { fontStyle: 'normal', textColor: [100, 116, 139] }
      }
    });

    const pageCount = (doc as any).internal.getNumberOfPages();
    for (let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text(`Página ${i} de ${pageCount}`, 148, 200, { align: 'center' });
    }

    doc.save(`resumen_gestion_${todayStr.replace(/\//g, '-')}.pdf`);
    setShowExportSummaryChoice(false);
  };

  const handleExportManagementSummaryExcel = async () => {
    setIsExportingExcel(true);
    try {
      const { months, sortedMonthKeys } = getManagementSummaryData();
      const data: any[] = [];

      const workshopKeys = ['pesados', 'camiones', 'livianos', 'contenedores', 'alquilados'] as const;

      // Recopilar todos los ingresos para obtener su evaluación de costos reales (Carpeta de Arrastre)
      const allSummaryEntries: MaintenanceEntry[] = [];
      sortedMonthKeys.forEach(key => {
        const monthData = months[key];
        workshopKeys.forEach(wKey => {
          monthData.workshops[wKey].entries.forEach((e: any) => {
            if (e.entryObj) allSummaryEntries.push(e.entryObj);
          });
        });
      });

      const costoRealMap = await getCostoRealForEntries(allSummaryEntries);

      // Header Info
      data.push(['Resumen de Gestión - GEyT']);
      data.push([`Fecha de Emisión: ${new Date().toLocaleDateString('es-AR')}`]);
      data.push(['* Nota: No se computan aquellos equipos cuya estadía registrada sea de cero (0) días.']);
      data.push([]);

      const workshopLabels: Record<typeof workshopKeys[number], string> = {
        pesados: 'Taller Pesados',
        camiones: 'Taller Camiones',
        livianos: 'Taller Livianos',
        contenedores: 'Taller Contenedores',
        alquilados: 'Equipos Alquilados'
      };

      sortedMonthKeys.forEach(key => {
        const monthData = months[key];
        data.push([monthData.label]);
        data.push([]);

        let monthTotalRepuestos = 0;
        let monthTotalSott = 0;
        let monthTotalMO = 0;
        let monthCostoTotal = 0;

        workshopKeys.forEach(wKey => {
          const wData = monthData.workshops[wKey];
          if (wData.entries.length === 0) return;

          data.push([workshopLabels[wKey]]);
          data.push([
            'Interno',
            'Marca y Modelo',
            'Hs/Km',
            'Año',
            'Fecha Operativo',
            'Estadía',
            'Repar.',
            'Repue.',
            'Prueb.',
            'Facturación Disp.',
            'Total Repuestos',
            'Total SOTT',
            'Total MO',
            'Costo Total'
          ]);

          const firstDataExcelRow = data.length + 1;
          let workshopTotalRepuestos = 0;
          let workshopTotalSott = 0;
          let workshopTotalMO = 0;
          let workshopCostoTotal = 0;

          wData.entries.forEach((e: any) => {
            const costoReal = e.entryId ? costoRealMap[e.entryId] : undefined;
            const totalRepuestos = Number(costoReal?.subtotal_rc) || 0;
            const totalSott = Number(costoReal?.subtotal_sott) || 0;
            const totalMO = Number(costoReal?.costo_mano_obra) || 0;
            const costoTotal = totalRepuestos + totalSott + totalMO;

            workshopTotalRepuestos += totalRepuestos;
            workshopTotalSott += totalSott;
            workshopTotalMO += totalMO;
            workshopCostoTotal += costoTotal;

            const currentExcelRow = data.length + 1;
            data.push([
              e.interno,
              e.marcaModelo,
              e.uso,
              e.year,
              e.fechaOperativo,
              e.totalDays,
              e.repairDays,
              e.partsDays,
              e.testingDays,
              e.billing,
              totalRepuestos,
              totalSott,
              totalMO,
              { t: 'n', f: `SUM(K${currentExcelRow}:M${currentExcelRow})`, v: costoTotal }
            ]);
          });

          const lastDataExcelRow = data.length;
          const subtotalExcelRow = data.length + 1;

          monthTotalRepuestos += workshopTotalRepuestos;
          monthTotalSott += workshopTotalSott;
          monthTotalMO += workshopTotalMO;
          monthCostoTotal += workshopCostoTotal;

          data.push([
            'SUBTOTAL TALLER',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            wData.billing,
            { t: 'n', f: `SUM(K${firstDataExcelRow}:K${lastDataExcelRow})`, v: workshopTotalRepuestos },
            { t: 'n', f: `SUM(L${firstDataExcelRow}:L${lastDataExcelRow})`, v: workshopTotalSott },
            { t: 'n', f: `SUM(M${firstDataExcelRow}:M${lastDataExcelRow})`, v: workshopTotalMO },
            { t: 'n', f: `SUM(K${subtotalExcelRow}:M${subtotalExcelRow})`, v: workshopCostoTotal }
          ]);
          data.push([]);
        });

        const monthTotalExcelRow = data.length + 1;
        data.push([
          `TOTAL MES ${monthData.label}`,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          monthData.monthTotalBilling,
          monthTotalRepuestos,
          monthTotalSott,
          monthTotalMO,
          { t: 'n', f: `SUM(K${monthTotalExcelRow}:M${monthTotalExcelRow})`, v: monthCostoTotal }
        ]);
        data.push([]);
        data.push([]);
      });

      // Dashboard Info
      data.push(['Indicadores Generales (Dashboard)']);
      data.push(['Indicador', 'Valor', 'Descripción']);
      
      // Re-calculating dashboard stats (same logic as PDF)
      const totalEntries = entries.length;
      let totalStayDaysAcrossAll = 0;
      let totalRepairDays = 0;
      let totalPartsDays = 0;
      let entriesWithStay = 0;
      const todayReport = new Date();
      todayReport.setHours(0, 0, 0, 0);
      const todayStrISO = todayReport.toISOString().split('T')[0];
      let operativeCount = 0;
      let waitingPartsCount = 0;
      let currentlyInWorkshop = 0;

      const getDiffDays = (d1: string, d2: string) => {
        const start = new Date(d1 + 'T00:00:00');
        const end = new Date(d2 + 'T00:00:00');
        return Math.max(0, Math.floor((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
      };

      entries.forEach(entry => {
        const estado = entry.estado || 'REPARACION';
        const isCurrentlyOperative = estado === 'OPERATIVO';
        const stayDays = getDiffDays(entry.fecha_ingreso, isCurrentlyOperative ? (entry.fecha_salida || todayStrISO) : todayStrISO);
        totalStayDaysAcrossAll += stayDays;
        if (stayDays > 0) {
          entriesWithStay++;
          totalRepairDays += Number(entry.estadia_reparacion || 0);
          totalPartsDays += Number(entry.estadia_compras || 0);
        }
        if (isCurrentlyOperative) {
          operativeCount++;
        } else {
          currentlyInWorkshop++;
          if (estado === 'COMPRAS') waitingPartsCount++;
        }
      });

      const avgStay = totalEntries > 0 ? (totalStayDaysAcrossAll / totalEntries).toFixed(2) : "0.00";
      const avgRepairDays = entriesWithStay > 0 ? (totalRepairDays / entriesWithStay).toFixed(2) : "0.00";
      const avgPartsDays = entriesWithStay > 0 ? (totalPartsDays / entriesWithStay).toFixed(2) : "0.00";

      data.push(['Estadía Promedio', `${avgStay} días`, 'Suma(estadías) / total ingresos']);
      data.push(['Equipos en Taller', currentlyInWorkshop, 'Maquinaria fuera de servicio hoy']);
      data.push(['Esperando Repuestos', waitingPartsCount, 'Equipos con estado "COMPRAS"']);
      data.push(['Promedio en Reparación', `${avgRepairDays} días`, 'Suma(estadía_reparación) / equipos intervenidos']);
      data.push(['Promedio Espera Repuestos', `${avgPartsDays} días`, 'Suma(estadía_compras) / equipos intervenidos']);
      data.push(['Operativos', operativeCount, 'Equipos con service finalizado']);

      const ws = XLSX.utils.aoa_to_sheet(data);
      ws['!cols'] = [
        { wch: 16 },
        { wch: 28 },
        { wch: 10 },
        { wch: 8 },
        { wch: 15 },
        { wch: 10 },
        { wch: 9 },
        { wch: 9 },
        { wch: 9 },
        { wch: 18 },
        { wch: 16 },
        { wch: 14 },
        { wch: 14 },
        { wch: 15 }
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Resumen de Gestión");
      
      XLSX.writeFile(wb, `resumen_gestion_${new Date().toLocaleDateString('es-AR').replace(/\//g, '-')}.xlsx`);
      setShowExportSummaryChoice(false);
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleSaveEditEntry = async (entryId: string) => {
    setIsProcessing(true);
    try {
      const { error } = await supabase.from('ingresos_taller').update(editEntryData).eq('id', entryId);
      if (error) throw error;
      await refreshData();
      setEditingEntryId(null);
    } catch (e) {
      alert("Error actualizando ingreso: " + (e as any).message);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSaveEditAction = async () => {
    if (!editActionData.descripcion.trim()) return;
    setIsProcessing(true);
    try {
      const { error } = await supabase.from('acciones_taller').update(editActionData).eq('id', editingActionId);
      if (error) throw error;
      await refreshData();
      setEditingActionId(null);
    } catch (e) {
      alert("Error actualizando acción: " + (e as any).message);
    } finally {
      setIsProcessing(false);
    }
  };

  const confirmDeleteEntry = async () => {
    if (deleteConfirmId) {
      setIsProcessing(true);
      try {
        const { error } = await supabase.from('ingresos_taller').delete().eq('id', deleteConfirmId);
        if (error) throw error;
        await refreshData();
        setDeleteConfirmId(null);
      } catch (e) {
        alert("Error eliminando historial: " + (e as any).message);
      } finally {
        setIsProcessing(false);
      }
    }
  };

  return (
    <div className="space-y-6">
      {pdfExportError && (
        <div className="fixed bottom-5 right-5 z-[80] max-w-md bg-red-50 border-2 border-red-300 text-red-900 px-4 py-3.5 rounded-2xl flex items-start justify-between gap-3 shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-start gap-2.5 text-xs font-bold leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{pdfExportError}</span>
          </div>
          <button
            onClick={() => setPdfExportError(null)}
            className="text-red-500 hover:text-red-700 p-1 rounded-lg shrink-0"
            title="Cerrar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black text-slate-800 uppercase tracking-tighter">Historial / Equipos Operativos</h2>
          <p className="text-xs text-slate-500 mt-1 font-bold uppercase tracking-widest">Registros finalizados y entregados</p>
        </div>
        <div className="flex flex-col md:flex-row gap-2">
          <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-xl px-3 py-1">
            <Calendar className="w-4 h-4 text-slate-400" />
            <div className="flex items-center gap-1">
              <input 
                type="date" 
                className="text-xs font-bold text-slate-600 outline-none bg-transparent"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                placeholder="Desde"
              />
              <span className="text-slate-300">|</span>
              <input 
                type="date" 
                className="text-xs font-bold text-slate-600 outline-none bg-transparent"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                placeholder="Hasta"
              />
              {(startDate || endDate) && (
                <button 
                  onClick={() => { setStartDate(''); setEndDate(''); }}
                  className="ml-1 text-slate-400 hover:text-red-500 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Buscar por interno, obra..."
              className="pl-10 pr-4 py-2 bg-white border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-green-500 w-full md:w-64 text-sm font-medium"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <select 
            className="bg-white border border-slate-200 rounded-xl px-4 py-2 text-sm font-bold text-slate-600 outline-none focus:ring-2 focus:ring-green-500"
            value={workshopFilter}
            onChange={(e: any) => setWorkshopFilter(e.target.value)}
          >
            <option value="all">TODOS LOS TALLERES</option>
            <option value="pesados">TALLER PESADOS (E)</option>
            <option value="camiones">TALLER CAMIONES (A/V)</option>
            <option value="livianos">TALLER LIVIANOS (G/V)</option>
            <option value="contenedores">TALLER CONTENEDORES (X)</option>
            <option value="alquilados">EQUIPOS ALQUILADOS (Q)</option>
          </select>
          <button 
            onClick={handleExportManagementSummary}
            className="flex items-center justify-center gap-2 bg-green-700 text-white px-4 py-2 rounded-xl hover:bg-green-800 transition-all shadow-lg text-xs font-black uppercase tracking-widest"
          >
            <BarChart3 className="w-4 h-4" /> Resumen de Gestión
          </button>
          <button 
            onClick={handleExportPDF}
            className="flex items-center justify-center gap-2 bg-slate-800 text-white px-4 py-2 rounded-xl hover:bg-slate-900 transition-all shadow-lg text-xs font-black uppercase tracking-widest"
          >
            <Download className="w-4 h-4" /> Exportar Operativos
          </button>
        </div>
      </div>

      {showExportSummaryChoice && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-200">
            <div className="p-8">
              <div className="flex justify-between items-start mb-6">
                <div>
                  <h3 className="text-xl font-black text-slate-800 uppercase tracking-tighter">Exportar Resumen</h3>
                  <p className="text-xs text-slate-500 mt-1 font-bold uppercase tracking-widest leading-relaxed">Seleccione el formato de descarga deseado</p>
                </div>
                <button onClick={() => setShowExportSummaryChoice(false)} className="p-2 hover:bg-slate-100 rounded-full transition-colors">
                  <X className="w-5 h-5 text-slate-400" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-4">
                <button 
                  onClick={handleExportManagementSummaryPDF}
                  className="flex items-center gap-4 p-5 rounded-2xl border-2 border-slate-100 hover:border-red-500 bg-white hover:bg-red-50/30 transition-all group"
                >
                  <div className="p-3 bg-red-100 rounded-xl text-red-600 transition-transform group-hover:scale-110">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-black text-slate-800 uppercase tracking-tight">Formato PDF</p>
                    <p className="text-[10px] text-slate-500 font-bold uppercase">Documento para impresión</p>
                  </div>
                </button>

                <button 
                  onClick={handleExportManagementSummaryExcel}
                  disabled={isExportingExcel}
                  className="flex items-center gap-4 p-5 rounded-2xl border-2 border-slate-100 hover:border-green-500 bg-white hover:bg-green-50/30 transition-all group disabled:opacity-60"
                >
                  <div className="p-3 bg-green-100 rounded-xl text-green-600 transition-transform group-hover:scale-110">
                    {isExportingExcel ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      <Download className="w-6 h-6" />
                    )}
                  </div>
                  <div className="text-left">
                    <p className="text-sm font-black text-slate-800 uppercase tracking-tight">
                      {isExportingExcel ? 'Generando Excel...' : 'Hoja de Cálculo (Excel)'}
                    </p>
                    <p className="text-[10px] text-slate-500 font-bold uppercase">Archivo para análisis de datos</p>
                  </div>
                </button>
              </div>
            </div>
            
            <div className="bg-slate-50 p-4 border-t border-slate-100 flex justify-end">
              <button 
                onClick={() => setShowExportSummaryChoice(false)}
                className="px-6 py-2 text-xs font-black uppercase tracking-widest text-slate-400 hover:text-slate-600 transition-colors"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[1200px]">
            <thead className="bg-slate-50 text-slate-500 text-[10px] font-black uppercase tracking-[0.2em] border-b border-slate-200">
              <tr>
                <th className="px-4 py-4">Equipo / Interno</th>
                <th className="px-4 py-4">Ingreso / Obra</th>
                <th className="px-4 py-4">Motivo / Informe Fallas</th>
                <th className="px-4 py-4">Último Avance / Estado</th>
                <th className="px-4 py-4">Observaciones</th>
                <th className="px-4 py-4 text-center">Estadía</th>
                <th className="px-4 py-4 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="text-sm divide-y divide-slate-100">
              {filteredEntries.map(entry => {
                const eq = equipment.find(e => e.id === entry.equipo_id);
                const { isOperative, totalDays, endDate } = getWorkshopStatus(entry);
                const loss = calculateLoss(totalDays, eq);
                const actions = (entry.acciones_taller || []).filter(a => a.responsable !== 'Sistema');
                const lastAction = actions[actions.length - 1];
                
                const isEditingEntry = editingEntryId === entry.id;

                return (
                  <tr key={entry.id} className="bg-green-50/30 border-t-2 border-slate-200 group">
                    <td className="px-4 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-green-100 text-green-700 rounded-xl flex items-center justify-center font-black text-xs shadow-sm border border-green-200">
                          {entry.equipo_id}
                        </div>
                        {/* Maintenance Goal Display */}
                        {(() => {
                          const goal = getGoalStatus(entry.fecha_ingreso, entry.fecha_salida);
                          return (
                            <div 
                              className={`p-1.5 rounded border flex flex-col items-center justify-center cursor-help transition-all hover:shadow-md ${goal.bgColor} ${goal.color.replace('text-', 'border-')}`}
                              title={`Objetivo de estadía: ${MAINTENANCE_GOAL} días. Se calcula desde la fecha de ingreso.`}
                            >
                              <span className="text-[7px] font-black uppercase opacity-60">Objetivo {MAINTENANCE_GOAL}d</span>
                              <span className={`text-[9px] font-black leading-none ${goal.color}`}>
                                {goal.remaining} {goal.label}
                              </span>
                            </div>
                          );
                        })()}
                        <div>
                          <p className="font-black text-slate-800 leading-none">{eq?.marca || 'S/M'} {eq?.modelo || ''}</p>
                          <p className="text-[10px] text-slate-400 font-bold uppercase mt-1">{eq?.tipo || 'Equipo'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {isEditingEntry ? (
                        <div className="space-y-1">
                          <input type="date" value={editEntryData.fecha_ingreso} onChange={e => setEditEntryData({...editEntryData, fecha_ingreso: e.target.value})} className="w-full p-1 text-xs border rounded" />
                          <input type="text" value={editEntryData.obra_asignada} onChange={e => setEditEntryData({...editEntryData, obra_asignada: e.target.value})} className="w-full p-1 text-xs border rounded" />
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5 text-slate-700 font-bold">
                            <Calendar className="w-3 h-3 text-slate-400" />
                            {formatDateDisplay(entry.fecha_ingreso)}
                          </div>
                          <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-bold uppercase mt-1">
                            <MapPin className="w-3 h-3" />
                            {entry.obra_asignada || 'Sin Obra'}
                          </div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      {isEditingEntry ? (
                        <textarea value={editEntryData.informe_fallas} onChange={e => setEditEntryData({...editEntryData, informe_fallas: e.target.value})} className="w-full p-1 text-xs border rounded h-12" />
                      ) : (
                        <p className="text-xs text-slate-600 font-medium line-clamp-2 max-w-xs italic">
                          "{entry.informe_fallas || 'Sin informe inicial'}"
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col gap-2">
                        <div className="flex items-center gap-2">
                          <div className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-black uppercase tracking-tight shadow-sm bg-green-600 text-white">
                            <CheckCircle className="w-3 h-3 mr-1" /> OPERATIVO
                          </div>
                          <span className="text-[10px] text-slate-400 font-bold uppercase">Finalizado el {formatDateDisplay(endDate || '')}</span>
                        </div>
                        {lastAction && (
                          <div className="p-2 bg-white rounded-lg border border-slate-100 shadow-sm">
                            <p className="text-[10px] text-slate-800 font-bold leading-tight">{lastAction.descripcion}</p>
                            <p className="text-[9px] text-slate-400 font-medium mt-1 uppercase">{lastAction.responsable} • {formatDateDisplay(lastAction.fecha_accion)}</p>
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      {isEditingEntry ? (
                        <textarea value={editEntryData.observaciones} onChange={e => setEditEntryData({...editEntryData, observaciones: e.target.value})} className="w-full p-1 text-xs border rounded h-12" placeholder="Observaciones finales..." />
                      ) : (
                        <p className="text-xs text-slate-500 font-medium line-clamp-2 max-w-xs">
                          {entry.observaciones || '-'}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-4 text-center">
                      <div className="inline-flex flex-col items-center">
                        <span className="text-lg font-black text-slate-800 leading-none">{totalDays}</span>
                        <span className="text-[9px] text-slate-400 font-black uppercase tracking-tighter">Días Totales</span>
                        
                        <div className="mt-2 flex flex-col gap-1">
                          {(() => {
                            const b = getStayBreakdown(entry);
                            return (
                              <>
                                <div className="flex items-center gap-1.5" title="Demora por Reparaciones">
                                  <div className="w-1.5 h-1.5 rounded-full bg-blue-500"></div>
                                  <span className="text-[8px] font-bold text-slate-500 uppercase">Rep: {b.repairDays}d</span>
                                </div>
                                <div className="flex items-center gap-1.5" title="Demora por Prueba de Equipos">
                                  <div className="w-1.5 h-1.5 rounded-full bg-purple-500"></div>
                                  <span className="text-[8px] font-bold text-slate-500 uppercase">Pru: {b.testingDays}d</span>
                                </div>
                                <div className="flex items-center gap-1.5" title="Demora por Compra de Repuestos">
                                  <div className="w-1.5 h-1.5 rounded-full bg-orange-500"></div>
                                  <span className="text-[8px] font-bold text-slate-500 uppercase">Comp: {b.partsDays}d</span>
                                </div>
                              </>
                            );
                          })()}
                        </div>

                        <div 
                          className="mt-2 px-1.5 py-0.5 bg-red-50 text-red-700 text-[9px] font-black rounded border border-red-100 cursor-help"
                          title="Impacto económico estimado por inactividad del equipo"
                        >
                          {formatCurrencyAbbr(loss)}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex items-center justify-center gap-2">
                        {isEditingEntry ? (
                          <>
                            <button onClick={() => handleSaveEditEntry(entry.id)} className="p-2 bg-green-600 text-white rounded-lg shadow-md"><Check className="w-4 h-4" /></button>
                            <button onClick={() => setEditingEntryId(null)} className="p-2 bg-slate-200 text-slate-600 rounded-lg"><X className="w-4 h-4" /></button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => { setSelectedEntryForActions(entry); setShowActionsModal(true); }} className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-all" title="Historial de Avances"><Clock className="w-4 h-4" /></button>
                            <button 
                              onClick={() => handleExportCarpetaPDF(entry)} 
                              disabled={exportingPdfId !== null}
                              className="p-2 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-xl transition-all disabled:opacity-60" 
                              title={exportingPdfId === entry.id ? 'Generando Carpeta de Arrastre...' : 'Carpeta de Arrastre'}
                            >
                              {exportingPdfId === entry.id ? (
                                <Loader2 className="w-4 h-4 text-green-600 animate-spin" />
                              ) : (
                                <FolderDown className="w-4 h-4 text-green-600" />
                              )}
                            </button>
                            <button
                              onClick={() => {
                                setEntryForCostModal(entry);
                                setShowCostModal(true);
                              }}
                              className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl transition-all"
                              title="Cálculo de Costo Real de la Intervención"
                            >
                              <Calculator className="w-4 h-4 text-emerald-600" />
                            </button>
                            <button onClick={() => { setEditingEntryId(entry.id); setEditEntryData({ obra_asignada: entry.obra_asignada || '', informe_fallas: entry.informe_fallas || '', fecha_ingreso: entry.fecha_ingreso, fecha_salida: entry.fecha_salida || '', observaciones: entry.observaciones || '' }); }} className="p-2 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-xl transition-all"><Edit2 className="w-4 h-4" /></button>
                            <button onClick={() => setDeleteConfirmId(entry.id)} className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all"><Trash2 className="w-4 h-4" /></button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredEntries.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-400 italic font-medium">
                    No hay equipos operativos registrados en el historial.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showActionsModal && selectedEntryForActions && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-md animate-in fade-in duration-300">
          <div className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[80vh] overflow-hidden flex flex-col border border-white/20">
            <div className="bg-slate-900 p-6 text-white flex justify-between items-center">
              <div className="flex items-center gap-4">
                <div className="px-3 h-12 min-w-12 bg-indigo-600 rounded-2xl flex items-center justify-center font-black text-base shadow-lg shadow-indigo-900/40">
                  {selectedEntryForActions.equipo_id}
                </div>
                <div>
                  <h3 className="text-xl font-black uppercase tracking-tighter">Historial de Avances</h3>
                  <p className="text-xs text-slate-400 font-bold uppercase tracking-widest">Cronología de intervenciones en taller</p>
                </div>
              </div>
              <button onClick={() => setShowActionsModal(false)} className="p-2 hover:bg-slate-800 rounded-full transition-all"><X className="w-6 h-6" /></button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 bg-slate-50/50">
              <div className="space-y-4">
                {(() => {
                  const actions = (selectedEntryForActions.acciones_taller || []).filter(a => a.responsable !== 'Sistema');
                  return actions.length > 0 ? (
                    actions.map((action, idx) => (
                      <div key={action.id} className="relative pl-8 before:absolute before:left-3 before:top-0 before:bottom-0 before:w-0.5 before:bg-slate-200 last:before:h-4">
                        <div className="absolute left-0 top-1 w-6 h-6 bg-white border-2 border-indigo-500 rounded-full flex items-center justify-center z-10">
                          <div className="w-2 h-2 bg-indigo-500 rounded-full"></div>
                        </div>
                        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
                          <div className="flex justify-between items-start mb-2">
                            <span className="text-[10px] font-black text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded uppercase tracking-wider">
                              {formatDateDisplay(action.fecha_accion)}
                            </span>
                            <span className="text-[9px] font-bold text-slate-400 uppercase">
                              Resp: {action.responsable}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700 font-medium leading-relaxed">
                            {action.descripcion}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-12 text-slate-400 italic font-medium">
                      No hay avances registrados para este equipo.
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="p-6 bg-white border-t border-slate-100 flex justify-end">
              <button onClick={() => setShowActionsModal(false)} className="px-8 py-3 bg-slate-800 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-900 transition-all shadow-xl">
                Cerrar Historial
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-8 text-center border border-slate-200">
            <div className="w-20 h-20 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-6 shadow-inner"><AlertTriangle className="w-10 h-10" /></div>
            <h3 className="text-xl font-black text-slate-800 mb-2 uppercase tracking-tighter">¿Eliminar Registro?</h3>
            <p className="text-sm text-slate-500 mb-8 font-medium">Esta acción borrará permanentemente este ingreso del historial. Esta operación no se puede deshacer.</p>
            <div className="flex gap-4">
              <button onClick={() => setDeleteConfirmId(null)} className="flex-1 px-6 py-3 bg-slate-100 text-slate-600 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-200 transition-all">Cancelar</button>
              <button onClick={confirmDeleteEntry} disabled={isProcessing} className="flex-1 px-6 py-3 bg-red-600 text-white rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-red-700 transition-all shadow-xl shadow-red-900/20 disabled:bg-slate-300">
                {isProcessing ? 'Eliminando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Cálculo de Costo Real de Intervención */}
      {showCostModal && entryForCostModal && (
        <OperativeCostModal
          isOpen={showCostModal}
          onClose={() => {
            setShowCostModal(false);
            setEntryForCostModal(null);
          }}
          entry={entryForCostModal}
          equipment={equipment.find(eq => eq.id === entryForCostModal.equipo_id) || null}
          onConfirm={async () => {
            await refreshData();
          }}
          allowOperativeDateEdit={false}
          isHistoryMode={true}
        />
      )}
    </div>
  );
};

export default HistoryView;
