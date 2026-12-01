import { EntityTable } from "@/components/sfa/entity-table";
import { PageHeader } from "@/components/sfa/page-header";
import { connectToDatabase } from "@/lib/mongodb";
import { toPlainRows, type Column, type Field } from "@/lib/sfa-ui";
import MediaAssetModel from "@/models/MediaAsset";

export const dynamic = "force-dynamic";

const columns: Column[] = [
  { key: "title", label: "Title" },
  { key: "imageCount", label: "Images", type: "number" },
  { key: "createdAt", label: "Added", type: "date", secondary: true },
];

export default async function MediaPage() {
  await connectToDatabase();

  const docs = await MediaAssetModel.find({ kind: "media" }).sort({ createdAt: -1 }).lean();
  // The list only needs how many images each title holds, not the images themselves.
  const rows = toPlainRows(docs).map(({ images, ...row }) => ({
    ...row,
    imageCount: Array.isArray(images) ? images.length : 0,
  }));

  const fields: Field[] = [{ key: "title", label: "Title", required: true, wide: true }];

  return (
    <div className="flex flex-1 flex-col gap-4">
      <PageHeader
        title="Media Gallery"
        description="Click a title to upload its images. Presentations pick their slides from here."
      />
      <EntityTable
        endpoint="/api/sfa/media"
        entityName="Item"
        labelKey="title"
        rows={rows}
        columns={columns}
        fields={fields}
        defaults={{ kind: "media", isActive: "true" }}
        detailHref="/sfa/e-detailing/media"
      />
    </div>
  );
}
