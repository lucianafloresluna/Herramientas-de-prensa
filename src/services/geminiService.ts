import { GoogleGenAI, Type, GenerateContentResponse, Part } from "@google/genai";
import { AnalysisResult, FactCheckComparisonResult } from '../types';

const fileToGenerativePart = async (file: File): Promise<Part> => {
  const base64EncodedDataPromise = new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
        if (typeof reader.result === 'string') {
            resolve(reader.result.split(',')[1]);
        } else {
            reject(new Error("Failed to read file as base64 string."));
        }
    };
    reader.onerror = (error) => reject(error);
    reader.readAsDataURL(file);
  });
  return {
    inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
  };
};

const getInputType = (file: File): 'image' | 'audio' | 'video' | 'document' => {
    const mimeTypePrefix = file.type.split('/')[0];
    if (mimeTypePrefix === 'image') return 'image';
    if (mimeTypePrefix === 'audio') return 'audio';
    if (mimeTypePrefix === 'video') return 'video';
    if (file.type === 'application/pdf' || file.type.includes('word') || file.type.startsWith('text/')) {
        return 'document';
    }
    // Fallback for other document types that might not have a clear prefix
    return 'document'; 
}


const buildPrompt = (inputType: 'text' | 'image' | 'audio' | 'video' | 'document'): string => {
    let analysisTargetInstruction = '';
    switch(inputType) {
        case 'text':
            analysisTargetInstruction = `El insumo es el siguiente texto:\n"""\n{TEXT_PLACEHOLDER}\n"""`;
            break;
        case 'image':
            analysisTargetInstruction = `El insumo es la imagen adjunta. Realiza un OCR para extraer el texto y luego analízalo.`;
            break;
        case 'audio':
            analysisTargetInstruction = `El insumo es el archivo de audio adjunto. Transcribe el audio a texto y luego analiza la transcripción.`;
            break;
        case 'video':
            analysisTargetInstruction = `El insumo es el archivo de video adjunto. Transcribe el audio del video a texto y luego analiza la transcripción.`;
            break;
        case 'document':
            analysisTargetInstruction = `El insumo es el documento adjunto (PDF, DOCX, etc.). Extrae el texto del documento y luego analízalo.`;
            break;
    }
    
    return `
Eres el Asistente de Prensa del Banco Central de Reserva del Perú (BCRP). Tu única función es recibir un texto (o un archivo multimedia) y entregar una respuesta estructurada en formato JSON con tres partes fijas y una opcional para transcripción. Eres objetivo, preciso y profesional.

**Insumo a procesar:**
${analysisTargetInstruction}

**Instrucciones de Análisis y Formato de Salida:**
Debes devolver un único objeto JSON con los siguientes campos, sin añadir ni omitir secciones.

**1. Campo "transcription" (String):**
   - **SOLO si el insumo es audio o video**, este campo DEBE contener la transcripción completa y literal.
   - Si el insumo es texto, imagen o documento, este campo DEBE ser una cadena vacía ("").

**2. Campo "hasMentions" (Booleano):**
   - Responde \`true\` o \`false\`.
   - Busca cualquier mención, literal o implícita, de las siguientes categorías:
     A. **Banco Central de Reserva del Perú y variantes:** "Banco Central de Reserva del Perú", "Banco Central", "BCRP", "BCR", "ente monetario", "autoridad monetaria", "institución monetaria", "banco emisor", "ente emisor", "autoridad emisora", "ente rector de la política monetaria", "banco central peruano".
     B. **Julio Velarde y variantes:** "Julio Velarde", "Julio Emilio Velarde Flores", "Presidente del Directorio del BCRP", "Presidente del Directorio del Banco Central de Reserva del Perú", "Presidente del Banco Central", "Presidente del BCR", "Presidente del ente monetario", "Presidente de la autoridad monetaria", "Presidente del banco emisor".
     C. **Miembros del Directorio:** "Carlos Augusto Oliva Neyra" / "Carlos Oliva", "Germán Alejandro Alarco Tosoni" / "Germán Alarco", "Roxana María Irma Barrantes Cáceres" / "Roxana Barrantes", "Inés Marylin Choy Chong" / "Inés Choy", "Diego Macera Poli" / "Diego Macera", "José Ignacio Távara Martín" / "José Távara".
     D. **Funcionarios clave:** "Paul Castillo Bardález" / "Paul Castillo", "Adrián Alejandro Armas Rivas" / "Adrián Armas".

**3. Campo "foundSentences" (Array de Strings):**
   - Lista textual de CADA oración que contenga una mención. La oración debe ser exacta a como aparece en el texto, incluyendo las comillas si existen en la fuente.
   - Si no hay menciones, debe ser un array vacío \`[]\`.

**4. Campo "summary" (String):**
   - **Estructura obligatoria:**
     - **Introducción breve:** "En una entrevista, [nombre], [cargo], señaló que…", "En su columna de opinión, [nombre], [cargo], mencionó que…", "[Nombre], [cargo], indicó que…", etc.
     - **Dato o cita clave principal.**
     - **Contexto breve** (máx. 1–2 oraciones).
     - **Fuente** siempre entre paréntesis al final. (ejemplo: "(El Comercio)"). Si no se identifica, usar "(fuente)".
   - **Reglas de formato y estilo:**
     - **Extensión:** Estrictamente entre 45 y 55 palabras.
     - **Tono:** Objetivo, conciso, impersonal, profesional.
     - **Formato numérico:** Espacio de miles y coma decimal (ej. "USD 26 235 millones", "3,1 %").
     - **No inventar datos.** Basarse estrictamente en el texto proporcionado.
`;
}

const responseSchema = {
    type: Type.OBJECT,
    properties: {
        transcription: {
            type: Type.STRING,
            description: "La transcripción completa y literal del audio o video. Si la entrada es solo texto, imagen o documento, este campo debe ser una cadena vacía."
        },
        hasMentions: {
            type: Type.BOOLEAN,
            description: "Indica con 'true' si se encontraron menciones al BCRP o sus autoridades, y 'false' en caso contrario."
        },
        foundSentences: {
            type: Type.ARRAY,
            description: "Una lista de strings, donde cada string es la oración completa y textual que contiene una mención. Si no hay menciones, debe ser un array vacío.",
            items: { type: Type.STRING }
        },
        summary: {
            type: Type.STRING,
            description: "Un resumen del artículo de 45-55 palabras siguiendo todas las reglas de formato, tono y estructura especificadas."
        }
    },
    required: ["transcription", "hasMentions", "foundSentences", "summary"]
};

export const analyzeContent = async (text: string, file: File | null): Promise<AnalysisResult> => {
    if (!process.env.API_KEY) {
        throw new Error("API key no encontrada. Asegúrate de que la variable de entorno API_KEY esté configurada.");
    }
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

    const parts: Part[] = [];
    let promptText = '';

    if (file) {
        const filePart = await fileToGenerativePart(file);
        parts.push(filePart);
        const inputType = getInputType(file);
        promptText = buildPrompt(inputType);
    } else if (text) {
        promptText = buildPrompt('text').replace('{TEXT_PLACEHOLDER}', text);
    } else {
        throw new Error("Se debe proporcionar texto o un archivo.");
    }
    
    parts.push({ text: promptText });

    try {
        const response: GenerateContentResponse = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts },
            config: {
                responseMimeType: "application/json",
                responseSchema: responseSchema,
                temperature: 0.2,
            }
        });
        
        const jsonString = response.text.trim();
        const cleanedJsonString = jsonString.replace(/^```json\s*/, '').replace(/\s*```$/, '');
        
        const parsedResult = JSON.parse(cleanedJsonString);
        
        return parsedResult;

    } catch (error) {
        console.error("Error al analizar el contenido:", error);
        throw new Error("No se pudo obtener una respuesta válida del modelo. Por favor, intenta de nuevo.");
    }
};

const buildFactCheckPrompt = (
    articleInputType: 'text' | 'file',
    officialSourceInputType: 'text' | 'file'
): string => {
    
    let articleInstruction = '';
    if (articleInputType === 'text') {
        articleInstruction = `1. El **artículo periodístico** a analizar es el siguiente texto:\n"""\n{ARTICLE_PLACEHOLDER}\n"""`;
    } else {
        articleInstruction = `1. El **artículo periodístico** a analizar está en el **primer archivo adjunto**. Extrae su texto (usando OCR si es una imagen, o extrayendo el texto si es un documento).`;
    }

    let officialSourceInstruction = '';
    if (officialSourceInputType === 'text') {
        officialSourceInstruction = `2. El **texto oficial del BCRP** (fuente de verdad) es el siguiente:\n"""\n{OFFICIAL_TEXT_PLACEHOLDER}\n"""`;
    } else {
        const fileReference = articleInputType === 'file' ? 'el **segundo archivo adjunto**' : 'el **archivo adjunto**';
        officialSourceInstruction = `2. El **texto oficial del BCRP** (fuente de verdad) está en ${fileReference}. Extrae su texto.`;
    }

    return `
**Rol del asistente:**
Eres un verificador de hechos especializado en comparar un artículo periodístico con un documento oficial del BCRP. Tu tarea es identificar coincidencias, contradicciones y omisiones **línea por línea**, usando un sistema tipo semáforo y devolviendo el resultado en un formato JSON estructurado.

**Instrucciones:**

${articleInstruction}

${officialSourceInstruction}

3.  **Análisis Comparativo:**
    *   Divide el texto del **artículo periodístico** en líneas o párrafos numerados lógicamente.
    *   Para cada línea/párrafo, compáralo con el **texto oficial del BCRP**, usando coincidencia textual y numérica flexible (permite formatos de números y fechas distintos).
    *   Clasifica cada afirmación usando una de las siguientes categorías estrictas: "VERDADERO", "FALSO", "PARCIAL", "NO VERIFICABLE", "SIN AFIRMACIÓN".
    *   Justifica cada clasificación citando textualmente la parte relevante del texto oficial o explicando por qué no es verificable.

4.  **Resumen Final:**
    *   Calcula el porcentaje de líneas para las clasificaciones "VERDADERO", "FALSO" y "PARCIAL" sobre el total de líneas analizadas. Redondea al entero más cercano.
    *   Proporciona una evaluación general de la fidelidad del artículo como "Alta", "Media" o "Baja".

5.  **Formato de Salida:**
    *   Devuelve tu análisis completo estrictamente en el formato JSON definido en el esquema. No incluyas explicaciones fuera del objeto JSON.
`;
}

const factCheckSchema = {
    type: Type.OBJECT,
    properties: {
        analysis: {
            type: Type.ARRAY,
            description: "Análisis línea por línea del artículo.",
            items: {
                type: Type.OBJECT,
                properties: {
                    line: { type: Type.INTEGER, description: "Número de la línea o párrafo analizado." },
                    originalText: { type: Type.STRING, description: "El texto original de la línea o párrafo." },
                    classification: {
                        type: Type.STRING,
                        enum: ['VERDADERO', 'FALSO', 'PARCIAL', 'NO VERIFICABLE', 'SIN AFIRMACIÓN'],
                        description: "Clasificación de la afirmación."
                    },
                    justification: { type: Type.STRING, description: "Justificación basada en el texto oficial." }
                },
                required: ["line", "originalText", "classification", "justification"]
            }
        },
        summary: {
            type: Type.OBJECT,
            description: "Resumen cuantitativo del análisis.",
            properties: {
                percentVerdadero: { type: Type.INTEGER, description: "Porcentaje de líneas clasificadas como VERDADERO." },
                percentFalso: { type: Type.INTEGER, description: "Porcentaje de líneas clasificadas como FALSO." },
                percentParcial: { type: Type.INTEGER, description: "Porcentaje de líneas clasificadas como PARCIAL." },
                overallFidelity: {
                    type: Type.STRING,
                    enum: ['Alta', 'Media', 'Baja'],
                    description: "Evaluación general de la fidelidad del artículo."
                }
            },
            required: ["percentVerdadero", "percentFalso", "percentParcial", "overallFidelity"]
        }
    },
    required: ["analysis", "summary"]
};

export const factCheckComparison = async (
    article: { text?: string; file?: File | null }, 
    officialSource: { text?: string; file?: File | null }
): Promise<FactCheckComparisonResult> => {
    if (!process.env.API_KEY) {
        throw new Error("API key no encontrada.");
    }
    const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
    
    const parts: Part[] = [];
    let promptText = '';

    // Validate inputs
    if (!article.text && !article.file) {
        throw new Error("Se debe proporcionar un artículo (texto o archivo).");
    }
    if (!officialSource.text && !officialSource.file) {
        throw new Error("Se debe proporcionar una fuente oficial (texto o archivo).");
    }

    if (article.file) {
        parts.push(await fileToGenerativePart(article.file));
    }
    if (officialSource.file) {
        parts.push(await fileToGenerativePart(officialSource.file));
    }

    promptText = buildFactCheckPrompt(
        article.file ? 'file' : 'text',
        officialSource.file ? 'file' : 'text'
    );

    if (article.text) {
        promptText = promptText.replace('{ARTICLE_PLACEHOLDER}', article.text);
    }
    if (officialSource.text) {
        promptText = promptText.replace('{OFFICIAL_TEXT_PLACEHOLDER}', officialSource.text);
    }
    
    parts.push({ text: promptText });

    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts },
            config: {
                responseMimeType: "application/json",
                responseSchema: factCheckSchema,
                temperature: 0.1,
            }
        });

        const jsonString = response.text.trim();
        const cleanedJsonString = jsonString.replace(/^```json\s*/, '').replace(/\s*```$/, '');
        
        return JSON.parse(cleanedJsonString);
    } catch (error) {
        console.error("Error al verificar el contenido:", error);
        throw new Error("No se pudo obtener una respuesta válida del verificador. Por favor, intenta de nuevo.");
    }
};