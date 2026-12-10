import SwiftUI
import UIKit
import Combine
import WebKit
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        let vc = ELUEBridgeViewController()
        ELUENav.shared.bridge = vc
        return vc
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// Which site the app opens, set per build in Xcode (build setting ELUE_SITE → Info.plist ELUESite):
// - Debug (Run from Xcode) and Beta (scheme «ELUE Beta», TestFlight for the team): the TEST site,
//   as the app «ÉLUE Beta» (com.elueiq.app.beta), so it sits next to the real app on a phone.
// - Release (scheme «App», the App Store): empty, so the live site from capacitor.config.json.
final class ELUEBridgeViewController: CAPBridgeViewController, WKScriptMessageHandler {
    private var urlObservation: NSKeyValueObservation?

    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        if let site = Bundle.main.object(forInfoDictionaryKey: "ELUESite") as? String,
           !site.isEmpty, let url = URL(string: site), let host = url.host {
            descriptor.serverURL = site
            descriptor.allowedNavigationHostnames = descriptor.allowedNavigationHostnames + [host]
        }
        return descriptor
    }

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        guard let webView = webView else { return }
        // The tab bar follows the page that is open (also client-side navigation).
        urlObservation = webView.observe(\.url, options: [.initial, .new]) { view, _ in
            let tab = ELUETab.from(view.url)
            DispatchQueue.main.async { ELUENav.shared.current = tab }
        }
        // The site tells the tab bar how many items are in the cart (components/NativeAppBridge.tsx).
        webView.configuration.userContentController.add(ELUEMessageProxy(self), name: "eluetab")
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if let count = body["cart"] as? Int {
            DispatchQueue.main.async { ELUENav.shared.cartCount = max(0, count) }
        }
    }

    // Opens a page of the site: in-page navigation when the site listens for it (no reload),
    // otherwise a normal page load.
    func go(_ path: String) {
        let safe = path.replacingOccurrences(of: "'", with: "")
        run("window.__elueNav ? window.dispatchEvent(new CustomEvent('elue:navigate', { detail: '\(safe)' })) : window.location.assign('\(safe)')")
    }

    func run(_ script: String) {
        webView?.evaluateJavaScript(script, completionHandler: nil)
    }
}

// WKUserContentController keeps its handlers strongly; this keeps the view controller weak.
final class ELUEMessageProxy: NSObject, WKScriptMessageHandler {
    weak var target: WKScriptMessageHandler?

    init(_ target: WKScriptMessageHandler) {
        self.target = target
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        target?.userContentController(userContentController, didReceive: message)
    }
}

// MARK: - Native tab bar

enum ELUETab: CaseIterable, Identifiable {
    case home, flavors, cart, account

    var id: Self { self }

    var title: String {
        switch self {
        case .home: return "الرئيسية"
        case .flavors: return "النكهات"
        case .cart: return "السلة"
        case .account: return "حسابي"
        }
    }

    var icon: String {
        switch self {
        case .home: return "house"
        case .flavors: return "square.grid.2x2"
        case .cart: return "bag"
        case .account: return "person"
        }
    }

    var path: String {
        switch self {
        case .home: return "/"
        case .flavors: return "/#flavors"
        case .cart: return "/order"
        case .account: return "/account"
        }
    }

    static func from(_ url: URL?) -> ELUETab? {
        guard let url = url else { return nil }
        let path = url.path
        if path.hasPrefix("/order") { return .cart }
        if path.hasPrefix("/account") { return .account }
        if path.hasPrefix("/products") || path.hasPrefix("/nutrition") { return .flavors }
        if path.isEmpty || path == "/" { return url.fragment == "flavors" ? .flavors : .home }
        return nil
    }
}

final class ELUENav: ObservableObject {
    static let shared = ELUENav()

    @Published var current: ELUETab? = .home
    @Published var cartCount = 0
    weak var bridge: ELUEBridgeViewController?

    func open(_ tab: ELUETab) {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        if current == tab && tab != .flavors {
            bridge?.run("window.scrollTo({ top: 0, behavior: 'smooth' })")
            return
        }
        current = tab
        bridge?.go(tab.path)
    }
}

struct ELUETabBar: View {
    @ObservedObject private var nav = ELUENav.shared
    @Environment(\.layoutDirection) private var direction

    private let accent = Color(red: 164 / 255, green: 90 / 255, blue: 68 / 255)
    private let muted = Color(red: 59 / 255, green: 42 / 255, blue: 35 / 255).opacity(0.55)
    private let cream = Color(red: 245 / 255, green: 239 / 255, blue: 230 / 255)

    var body: some View {
        HStack(spacing: 0) {
            ForEach(ELUETab.allCases) { tab in
                Button {
                    nav.open(tab)
                } label: {
                    item(tab, selected: nav.current == tab)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(Text(tab.title))
                .accessibilityAddTraits(nav.current == tab ? .isSelected : [])
            }
        }
        .background(cream.ignoresSafeArea(edges: .bottom))
        .overlay(Rectangle().fill(Color.black.opacity(0.08)).frame(height: 0.5), alignment: .top)
    }

    private func item(_ tab: ELUETab, selected: Bool) -> some View {
        VStack(spacing: 3) {
            ZStack {
                Image(systemName: selected ? tab.icon + ".fill" : tab.icon)
                    .font(.system(size: 20))
                    .frame(height: 24)
                if tab == .cart && nav.cartCount > 0 {
                    Text("\(nav.cartCount)")
                        .font(.system(size: 10, weight: .bold))
                        .foregroundColor(cream)
                        .padding(.horizontal, 5)
                        .padding(.vertical, 1)
                        .background(Capsule().fill(accent))
                        .offset(x: direction == .rightToLeft ? -12 : 12, y: -9)
                }
            }
            Text(tab.title)
                .font(.system(size: 10, weight: .medium))
        }
        .foregroundColor(selected ? accent : muted)
        .frame(maxWidth: .infinity)
        .padding(.top, 8)
        .padding(.bottom, 2)
        .contentShape(Rectangle())
    }
}
