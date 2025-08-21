import React, { useState, useRef } from 'react';
import { factCheckComparison, } from '../services/geminiService';
import { FactCheckComparisonResult, LineAnalysis } from '../types';
import { Spinner } from '../components/Spinner';
import { UploadIcon } from '../components/icons/UploadIcon';
import { DocumentTextIcon } from '../components/icons/DocumentTextIcon';

// --- STYLES ---
const classificationStyles: Record<LineAnalysis['classification'], { emoji: string; color: string; bg: string; border: string; }> = {
    'VERDADERO': { emoji: '🟢', color: 'text-green-800', bg: 'bg-green-50', border: 'border-green-200' },
    'FALSO': { emoji: '🔴', color: 'text-red-800', bg: 'bg-red-50', border: 'border-red-200' },
    'PARCIAL': { emoji: '🟡', color: 'text-yellow-800', bg: 'bg-yellow-50', border: 'border-yellow-200' },
    'NO VERIFICABLE': { emoji: '⚪', color: 'text-slate-700', bg: 'bg-slate-100', border: 'border-slate-200' },
    'SIN AFIRMACIÓN': { emoji: '⚫', color: 'text-gray-700', bg: 'bg-gray-200', border: 'border-gray-300' },
};


// --- REUSABLE INPUT COMPONENT ---
interface FileInputSectionProps {
    title: string;
    textValue: string;
    onTextChange: (value: string) => void;
    fileValue: File | null;
    onFileChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
    onFileRemove: () => void;
    fileInputRef: React.RefObject<HTMLInputElement>;
    fileInputId: string;
    isLoading: boolean;
    textAreaPlaceholder: string;
    buttonText: string;
}

const FileInputSection: React.FC<FileInputSectionProps> = ({ 
    title, textValue, onTextChange, fileValue, onFileChange, onFileRemove, fileInputRef, fileInputId, isLoading, textAreaPlaceholder, buttonText 
}) => {
    
    const renderFilePreview = (file: File | null) => {
        if (!file) return null;
        const fileType = file.type;
    
        if (fileType.startsWith('image/')) {
            return <img src={URL.createObjectURL(file)} alt="Vista previa" className="max-h-24 object-contain rounded-md mb-2" />;
        }
        
        if (fileType === 'application/pdf' || fileType.includes('word') || fileType.startsWith('text/')) {
             return <div className="flex flex-col items-center justify-center text-slate-600"><DocumentTextIcon className="w-16 h-16" /><span className="mt-2 text-xs font-medium">Documento</span></div>;
        }
        
        return <div className="flex flex-col items-center justify-center text-slate-600"><UploadIcon className="w-12 h-12" /><span className="mt-2 text-xs font-medium">Archivo</span></div>;
    }

    return (
        <div className="bg-white p-6 rounded-xl shadow-lg space-y-4">
            <h3 className="text-lg font-semibold text-gray-800">{title}</h3>
            <div className="relative">
                <textarea
                    className="w-full h-48 p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-shadow duration-200 resize-y disabled:bg-gray-100"
                    placeholder={textAreaPlaceholder}
                    value={textValue}
                    onChange={(e) => { onTextChange(e.target.value); if(fileValue) onFileRemove(); }}
                    disabled={isLoading || !!fileValue}
                />
                 {fileValue && (
                    <div className="absolute inset-0 bg-white p-4 rounded-lg flex flex-col items-center justify-center border-2 border-dashed border-blue-500">
                        {renderFilePreview(fileValue)}
                        <p className="text-xs font-medium text-gray-700 truncate max-w-full mt-1">{fileValue.name}</p>
                        <button onClick={onFileRemove} disabled={isLoading} className="mt-1 text-xs text-red-600 hover:text-red-800 font-medium">Quitar</button>
                    </div>
                )}
            </div>
            <div className="text-center text-sm text-gray-500">o</div>
            <input 
                type="file" 
                accept="image/*,application/pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" 
                ref={fileInputRef} 
                onChange={onFileChange} 
                className="hidden" 
                id={fileInputId}
                disabled={isLoading}
            />
            <label htmlFor={fileInputId} className={`w-full inline-flex items-center justify-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 ${isLoading ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                <UploadIcon className="h-5 w-5 mr-2" /> {buttonText}
            </label>
        </div>
    );
};


// --- MAIN PAGE COMPONENT ---
export const FactCheckPage: React.FC = () => {
    const [articleText, setArticleText] = useState<string>('');
    const [articleFile, setArticleFile] = useState<File | null>(null);
    const [officialText, setOfficialText] = useState<string>('');
    const [officialFile, setOfficialFile] = useState<File | null>(null);

    const [isLoading, setIsLoading] = useState<boolean>(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<FactCheckComparisonResult | null>(null);

    const articleFileInputRef = useRef<HTMLInputElement>(null);
    const officialFileInputRef = useRef<HTMLInputElement>(null);

    const handleArticleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setArticleFile(e.target.files[0]);
            setArticleText('');
        }
    };
    
    const handleOfficialFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setOfficialFile(e.target.files[0]);
            setOfficialText('');
        }
    };

    const handleRemoveArticleFile = () => {
        setArticleFile(null);
        if (articleFileInputRef.current) {
            articleFileInputRef.current.value = "";
        }
    };

    const handleRemoveOfficialFile = () => {
        setOfficialFile(null);
        if (officialFileInputRef.current) {
            officialFileInputRef.current.value = "";
        }
    };
    
    const handleSubmit = async () => {
        if ((!articleText.trim() && !articleFile) || (!officialText.trim() && !officialFile)) {
            setError("Por favor, proporciona el artículo y la fuente oficial.");
            return;
        };
        setIsLoading(true);
        setError(null);
        setResult(null);
        try {
            const factCheckResult = await factCheckComparison(
                { text: articleText, file: articleFile },
                { text: officialText, file: officialFile }
            );
            setResult(factCheckResult);
        } catch (err) {
            if (err instanceof Error) {
                setError(err.message);
            } else {
                setError('Ocurrió un error inesperado al verificar.');
            }
        } finally {
            setIsLoading(false);
        }
    };
    
    return (
        <div className="space-y-8 animate-fade-in">
            <div className="bg-white p-6 rounded-xl shadow-lg">
                <h2 className="text-xl font-semibold text-gray-800">Verificador de Datos por Comparación</h2>
                <p className="text-sm text-gray-500 mt-1">Compara un artículo (texto o archivo) con un documento oficial del BCRP para verificar su fidelidad.</p>
            </div>
            
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                <FileInputSection
                    title="1. Artículo Periodístico a Verificar"
                    textValue={articleText}
                    onTextChange={setArticleText}
                    fileValue={articleFile}
                    onFileChange={handleArticleFileChange}
                    onFileRemove={handleRemoveArticleFile}
                    fileInputRef={articleFileInputRef}
                    fileInputId="article-file-upload"
                    isLoading={isLoading}
                    textAreaPlaceholder="Pega aquí el texto del artículo..."
                    buttonText="Subir Archivo de Artículo"
                />
                <FileInputSection
                    title="2. Texto Oficial del BCRP"
                    textValue={officialText}
                    onTextChange={setOfficialText}
                    fileValue={officialFile}
                    onFileChange={handleOfficialFileChange}
                    onFileRemove={handleRemoveOfficialFile}
                    fileInputRef={officialFileInputRef}
                    fileInputId="official-file-upload"
                    isLoading={isLoading}
                    textAreaPlaceholder="Pega aquí el texto de la fuente oficial..."
                    buttonText="Subir Archivo Oficial"
                />
            </div>

            <div className="text-center">
                <button 
                    onClick={handleSubmit} 
                    disabled={isLoading || (!articleText.trim() && !articleFile) || (!officialText.trim() && !officialFile)} 
                    className="inline-flex items-center justify-center px-8 py-3 border border-transparent text-base font-medium rounded-md shadow-sm text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
                >
                    {isLoading ? ( <><Spinner isButtonSpinner={true} /> <span>Comparando...</span></> ) : 'Realizar Verificación'}
                </button>
            </div>

            {isLoading && <div className="text-center py-8"><Spinner /><p className="mt-2 text-sm text-gray-500">Analizando y comparando documentos...</p></div>}
            {error && <div className="text-red-700 bg-red-50 p-4 rounded-lg border border-red-200"><h4 className="font-bold">Error en la Verificación</h4><p>{error}</p></div>}

            {result && (
                <div className="bg-white p-6 rounded-xl shadow-lg space-y-6 animate-fade-in">
                    <h2 className="text-xl font-semibold text-gray-800 border-b pb-3">Informe de Verificación de Hechos – BCRP</h2>
                    <div className="space-y-4">
                        {result.analysis.map((item) => {
                            const style = classificationStyles[item.classification];
                            return (
                                <div key={item.line} className={`p-4 rounded-lg border ${style.bg} ${style.border}`}>
                                    <p className="font-mono text-xs text-gray-500">LÍNEA {item.line}</p>
                                    <p className="italic text-gray-800 my-2">"{item.originalText}"</p>
                                    <div className="flex items-center space-x-2">
                                        <span className="font-bold text-sm">{style.emoji} {item.classification}</span>
                                    </div>
                                    <div className="mt-2 pt-2 border-t border-dashed">
                                        <p className={`text-sm ${style.color}`}><span className="font-semibold">Justificación:</span> {item.justification}</p>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    <div className="pt-6 border-t">
                        <h3 className="text-lg font-semibold text-gray-800 mb-3">Resumen Final</h3>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-center">
                             <div className="p-3 bg-green-50 rounded-lg border border-green-200"><p className="font-bold text-xl text-green-700">{result.summary.percentVerdadero}%</p><p className="text-sm text-green-800">Verdadero</p></div>
                             <div className="p-3 bg-red-50 rounded-lg border border-red-200"><p className="font-bold text-xl text-red-700">{result.summary.percentFalso}%</p><p className="text-sm text-red-800">Falso</p></div>
                             <div className="p-3 bg-yellow-50 rounded-lg border border-yellow-200"><p className="font-bold text-xl text-yellow-700">{result.summary.percentParcial}%</p><p className="text-sm text-yellow-800">Parcial</p></div>
                             <div className={`p-3 rounded-lg border ${result.summary.overallFidelity === 'Alta' ? 'bg-blue-50 border-blue-200' : result.summary.overallFidelity === 'Media' ? 'bg-orange-50 border-orange-200' : 'bg-gray-200 border-gray-300'}`}><p className={`font-bold text-xl ${result.summary.overallFidelity === 'Alta' ? 'text-blue-700' : result.summary.overallFidelity === 'Media' ? 'text-orange-700' : 'text-gray-700'}`}>{result.summary.overallFidelity}</p><p className={`text-sm ${result.summary.overallFidelity === 'Alta' ? 'text-blue-800' : result.summary.overallFidelity === 'Media' ? 'text-orange-800' : 'text-gray-800'}`}>Fidelidad General</p></div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};