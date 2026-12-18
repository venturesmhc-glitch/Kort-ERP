import { RouterProvider } from 'react-router-dom';
import { ThemeProvider } from './theme/ThemeProvider';
import { ToastProvider } from './components/toast/ToastProvider';
import { ConfirmProvider } from './components/confirm/ConfirmProvider';
import { AuthProvider } from './modules/auth/AuthContext';
import { PlanProvider } from './modules/plan/PlanContext';
import { BusinessSettingsProvider } from './modules/business-settings/BusinessSettingsContext';
import { router } from './router';

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <ConfirmProvider>
          <BusinessSettingsProvider>
            <AuthProvider>
              <PlanProvider>
                <RouterProvider router={router} />
              </PlanProvider>
            </AuthProvider>
          </BusinessSettingsProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
