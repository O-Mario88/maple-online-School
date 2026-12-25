import { type ReactNode, useContext } from 'react';
import { View, type ViewProps } from 'react-native';
import { type Edge, type EdgeInsets, SafeAreaInsetsContext } from 'react-native-safe-area-context';

interface PageEdgesProps extends Omit<ViewProps, 'style'> {
  edges: readonly Edge[];
  style?: ViewProps['style'];
  children: ReactNode;
}

const NO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * Keeps a page clear of the notch and the home bar, less what the app's own bars already cover. The library's
 * SafeAreaView can't be used for this: in the phone apps it measures the window itself and never hears from the shell
 * (AppShell's SafeAreaInsetsContext) that the top bar is there, so the space was kept twice.
 */
export function PageEdges({ edges, style, children, ...rest }: PageEdgesProps) {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const kept = (edge: Edge) => (edges.includes(edge) ? insets[edge] : 0);
  return (
    <View {...rest} style={[style, { paddingTop: kept('top'), paddingRight: kept('right'), paddingBottom: kept('bottom'), paddingLeft: kept('left') }]}>
      {children}
    </View>
  );
}
