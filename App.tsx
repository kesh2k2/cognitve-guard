import React from 'react';
import {SafeAreaProvider, initialWindowMetrics} from 'react-native-safe-area-context';

import AppNavigator from './src/navigation/AppNavigator';

function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <AppNavigator />
    </SafeAreaProvider>
  );
}

export default App;
