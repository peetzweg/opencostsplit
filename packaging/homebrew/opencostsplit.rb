# The Homebrew formula for the CLI, as a template: the release workflow (.github/workflows/release.yml) fills
# in the version and each archive's SHA-256 (packaging/formula.mjs) and commits the result to
# peetzweg/homebrew-tap as Formula/opencostsplit.rb. Install with:
#
#   brew install peetzweg/tap/opencostsplit
#
# One binary, `costsplit`, and `ocs` as a symlink to it (the CLI reads its name from argv[0], so `ocs`
# usage lines say `ocs`). The binaries are Bun single executables built by the release workflow.
class Opencostsplit < Formula
  desc "Split costs with friends from the terminal, on the Open Cost Split protocol"
  homepage "https://opencostsplit.app"
  version "{{VERSION}}"
  license "MIT"

  on_macos do
    on_arm do
      url "https://github.com/peetzweg/opencostsplit/releases/download/v{{VERSION}}/costsplit-{{VERSION}}-darwin-arm64.tar.gz"
      sha256 "{{SHA256:darwin-arm64}}"
    end
    on_intel do
      url "https://github.com/peetzweg/opencostsplit/releases/download/v{{VERSION}}/costsplit-{{VERSION}}-darwin-x64.tar.gz"
      sha256 "{{SHA256:darwin-x64}}"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/peetzweg/opencostsplit/releases/download/v{{VERSION}}/costsplit-{{VERSION}}-linux-arm64.tar.gz"
      sha256 "{{SHA256:linux-arm64}}"
    end
    on_intel do
      url "https://github.com/peetzweg/opencostsplit/releases/download/v{{VERSION}}/costsplit-{{VERSION}}-linux-x64.tar.gz"
      sha256 "{{SHA256:linux-x64}}"
    end
  end

  def install
    bin.install "costsplit"
    bin.install_symlink "costsplit" => "ocs"
  end

  test do
    assert_equal version.to_s, shell_output("#{bin}/costsplit --version").strip
    assert_match "Usage: ocs", shell_output("#{bin}/ocs --help")
  end
end
