import React from "react";
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate
} from "react-router-dom";

import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import SignupPage from "./pages/SignupPage";
import CodeEditorPage from "./pages/CodeEditorPage";
import VisualizerPage from "./pages/VisualizerPage";

function App() {

    return (
        <BrowserRouter>

            <Routes>

                {/* Home Page */}
                <Route
                    path="/home"
                    element={<HomePage />}
                />

                {/* Login Page */}
                <Route
                    path="/login"
                    element={<LoginPage />}
                />

                {/* Signup Page */}
                <Route
                    path="/signup"
                    element={<SignupPage />}
                />

                <Route
                    path="/editor"
                    element={<CodeEditorPage />}
                />

                {/* Algorithm Visualizers Suite */}
                <Route
                    path="/visualizer"
                    element={<VisualizerPage />}
                />
                <Route
                    path="/algorithms"
                    element={<VisualizerPage />}
                />

                {/* Default */}
                <Route
                    path="/"
                    element={<Navigate to="/home" replace />}
                />

            </Routes>

        </BrowserRouter>
    );
}

export default App;