import { RoadmapView } from "@/components/roadmap-view";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RoadmapView key={id} id={id} />;
}
