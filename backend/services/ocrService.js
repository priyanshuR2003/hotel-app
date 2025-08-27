const Tesseract = require('tesseract.js');
const axios = require('axios');
const OCRTask = require('../models/OCRTask');

// Initialize Gemini AI (you'll need to install @google/generative-ai)
// const { GoogleGenerativeAI } = require('@google/generative-ai');
// const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const processMenuFile = async (taskId) => {
  try {
    const ocrTask = await OCRTask.findById(taskId);
    if (!ocrTask) {
      throw new Error('OCR task not found');
    }

    // Update processing step
    ocrTask.processingSteps.push({
      step: 'ocr_extraction',
      status: 'processing',
      startTime: new Date(),
    });
    await ocrTask.save();

    // Step 1: Extract text using Tesseract OCR
    console.log('Starting OCR extraction for:', ocrTask.fileName);

    const {
      data: { text },
    } = await Tesseract.recognize(ocrTask.fileUrl, 'eng', {
      logger: (m) => console.log('OCR Progress:', m),
    });

    ocrTask.rawOCRText = text;
    ocrTask.processingSteps[ocrTask.processingSteps.length - 1].status =
      'completed';
    ocrTask.processingSteps[ocrTask.processingSteps.length - 1].endTime =
      new Date();

    // Step 2: Process with AI (Gemini)
    ocrTask.processingSteps.push({
      step: 'ai_processing',
      status: 'processing',
      startTime: new Date(),
    });
    await ocrTask.save();

    console.log('Starting AI processing for extracted text...');

    // Process with AI to structure the menu items
    const structuredData = await processWithAI(text);

    ocrTask.aiStructuredOutput = structuredData;
    ocrTask.extractedItemsCount = structuredData.items
      ? structuredData.items.length
      : 0;
    ocrTask.processingSteps[ocrTask.processingSteps.length - 1].status =
      'completed';
    ocrTask.processingSteps[ocrTask.processingSteps.length - 1].endTime =
      new Date();

    // Mark as pending review
    ocrTask.status = 'pending_review';
    await ocrTask.save();

    console.log(
      `OCR processing completed for task ${taskId}. Found ${ocrTask.extractedItemsCount} items.`
    );
  } catch (error) {
    console.error('OCR processing error:', error);

    // Update task with error
    const ocrTask = await OCRTask.findById(taskId);
    if (ocrTask) {
      ocrTask.status = 'failed';
      if (ocrTask.processingSteps.length > 0) {
        const lastStep =
          ocrTask.processingSteps[ocrTask.processingSteps.length - 1];
        if (lastStep.status === 'processing') {
          lastStep.status = 'failed';
          lastStep.endTime = new Date();
          lastStep.error = error.message;
        }
      }
      await ocrTask.save();
    }
  }
};

const processWithAI = async (ocrText) => {
  try {
    // If Gemini API key is not available, use a simple regex-based parser
    if (!process.env.GEMINI_API_KEY) {
      console.log('Gemini API key not found, using fallback parser');
      return parseMenuWithRegex(ocrText);
    }

    // TODO: Implement Gemini AI processing
    // For now, using fallback parser
    console.log('Using fallback regex parser for menu processing');
    return parseMenuWithRegex(ocrText);

    /* 
    // Uncomment when you have Gemini API set up
    const model = genAI.getGenerativeModel({ model: "gemini-pro" });
    
    const prompt = `
    Please analyze this menu text extracted from OCR and convert it into a structured JSON format.
    Extract menu items with their names, prices, categories, and descriptions.
    
    Return the result in this exact JSON format:
    {
      "items": [
        {
          "name": "Item Name",
          "price": 0.00,
          "category": "Category Name",
          "description": "Item description if available"
        }
      ],
      "confidence": 0.95,
      "notes": "Any processing notes"
    }
    
    OCR Text:
    ${ocrText}
    `;

    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    
    // Parse the JSON response
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    } else {
      throw new Error('Could not parse AI response');
    }
    */
  } catch (error) {
    console.error('AI processing error:', error);
    // Fallback to regex parsing
    return parseMenuWithRegex(ocrText);
  }
};

const parseMenuWithRegex = (text) => {
  const items = [];
  const lines = text.split('\n').filter((line) => line.trim().length > 0);

  // Common patterns for menu items
  const patterns = [
    // Pattern 1: "Item Name ... Price" or "Item Name - Price"
    /^(.+?)[\s\.\-]+(?:Rs\.?\s*|₹\s*)?(\d+(?:\.\d{2})?)$/i,
    // Pattern 2: "Item Name Price" (price at end)
    /^(.+?)\s+(?:Rs\.?\s*|₹\s*)?(\d+(?:\.\d{2})?)$/i,
    // Pattern 3: "Price Item Name" (price at start)
    /^(?:Rs\.?\s*|₹\s*)?(\d+(?:\.\d{2})?)\s+(.+)$/i,
  ];

  let currentCategory = 'General';

  for (const line of lines) {
    const trimmedLine = line.trim();

    // Skip very short lines
    if (trimmedLine.length < 3) continue;

    // Check if this might be a category header (all caps, no numbers)
    if (
      trimmedLine.length < 30 &&
      trimmedLine === trimmedLine.toUpperCase() &&
      !/\d/.test(trimmedLine) &&
      !trimmedLine.includes('₹') &&
      !trimmedLine.includes('Rs')
    ) {
      currentCategory = trimmedLine;
      continue;
    }

    // Try to match menu item patterns
    let matched = false;

    for (const pattern of patterns) {
      const match = trimmedLine.match(pattern);
      if (match) {
        let name, price;

        if (pattern === patterns[2]) {
          // Price at start pattern
          price = parseFloat(match[1]);
          name = match[2].trim();
        } else {
          // Price at end patterns
          name = match[1].trim();
          price = parseFloat(match[2]);
        }

        // Validate the extracted data
        if (
          name.length > 2 &&
          name.length < 100 &&
          price > 0 &&
          price < 10000
        ) {
          // Clean up the name
          name = name.replace(/[\.]{2,}/g, '').trim();

          items.push({
            name,
            price,
            category: currentCategory,
            description: '',
          });
          matched = true;
          break;
        }
      }
    }

    // If no pattern matched but line contains price indicators, try simpler extraction
    if (!matched && (trimmedLine.includes('₹') || trimmedLine.includes('Rs'))) {
      const priceMatch = trimmedLine.match(
        /(?:Rs\.?\s*|₹\s*)?(\d+(?:\.\d{2})?)/
      );
      if (priceMatch) {
        const price = parseFloat(priceMatch[1]);
        let name = trimmedLine
          .replace(/(?:Rs\.?\s*|₹\s*)\d+(?:\.\d{2})?/g, '')
          .trim();
        name = name.replace(/[\.]{2,}/g, '').trim();

        if (
          name.length > 2 &&
          name.length < 100 &&
          price > 0 &&
          price < 10000
        ) {
          items.push({
            name,
            price,
            category: currentCategory,
            description: '',
          });
        }
      }
    }
  }

  return {
    items,
    confidence: 0.7, // Lower confidence for regex parsing
    notes: `Extracted ${items.length} items using regex parsing. Please review and edit as needed.`,
    processingMethod: 'regex',
  };
};

module.exports = {
  processMenuFile,
};
