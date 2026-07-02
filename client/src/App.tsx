import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { BatchPage } from "./pages/BatchPage";
import { HistoryPage } from "./pages/HistoryPage";
import { HomePage } from "./pages/HomePage";
import { SettingsPage } from "./pages/SettingsPage";
import { StudioPage } from "./pages/StudioPage";
import { StubPage } from "./pages/StubPage";
import { VoicesPage } from "./pages/VoicesPage";

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="batch" element={<BatchPage />} />
        <Route path="studio" element={<StudioPage />} />
        <Route path="voices" element={<VoicesPage />} />
        <Route path="history" element={<HistoryPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route
          path="timestamp"
          element={
            <StubPage
              title="Timestamp Streaming"
              description="Fish POST /v1/tts/stream/with-timestamp SSE alignment export."
            />
          }
        />
        <Route
          path="live"
          element={
            <StubPage
              title="Live WebSocket TTS"
              description="Backend WebSocket proxy to wss://api.fish.audio/v1/tts/live."
            />
          }
        />
      </Route>
    </Routes>
  );
}