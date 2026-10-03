import mongoose from 'mongoose';

/**
 * Pre-configured material templates shown in the vendor "Material Templates Library"
 * on the Create Listing page. `category` matches a ListingOption of category
 * 'template_category'; `materialType` / `packagingType` match ListingOption values.
 */
const materialTemplateSchema = new mongoose.Schema(
  {
    title: { type: String, required: [true, 'Template title is required'], trim: true, unique: true },
    category: { type: String, required: [true, 'Template category is required'], trim: true, index: true },
    badge: { type: String, default: '', trim: true },
    badgeTone: { type: String, enum: ['emerald', 'slate', ''], default: '' },
    tags: [{ type: String, trim: true }],
    description: { type: String, default: '', trim: true },
    imageUrl: { type: String, default: '', trim: true },
    minQuantityKg: { type: Number, required: true, min: 0 },
    materialType: { type: String, required: true, trim: true },
    purityGrade: { type: Number, default: null, min: 0, max: 100 },
    packagingType: { type: String, default: '', trim: true },
    sortOrder: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

const MaterialTemplate = mongoose.model('MaterialTemplate', materialTemplateSchema);

export default MaterialTemplate;
