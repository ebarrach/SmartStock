import java.io.BufferedWriter;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

public class StructureCode {

    private static final Set<String> IGNORED_FOLDERS = Set.of(
            ".git",
            ".idea",
            ".vscode",
            "node_modules",
            "target",
            "build",
            "dist",
            ".gradle",
            "out"
    );

    /**
     * Writes the directory tree in name order, skipping excluded directories.
     *
     * Version:
     * --------
     * specification: Esteban Barracho (v.1 09/11/25)
     * implement: Esteban Barracho (v.1 09/11/25)
     *
     * @param dirPath directory to visit
     * @param writer output for the current tree
     * @param indent indentation for entries in this directory
     * @throws IOException if a directory cannot be read or an entry cannot be written
     */
    private static void writeTree(
            Path dirPath,
            BufferedWriter writer,
            String indent
    ) throws IOException {

        List<Path> items;

        try (Stream<Path> stream = Files.list(dirPath)) {
            items = stream
                    .sorted(Comparator.comparing(
                            path -> path.getFileName().toString()
                    ))
                    .toList();
        }

        for (Path path : items) {

            String item = path.getFileName().toString();

            if (IGNORED_FOLDERS.contains(item)) {
                continue;
            }

            if (Files.isDirectory(path)) {

                writer.write(indent + item + "/");
                writer.newLine();

                writeTree(
                        path,
                        writer,
                        indent + "    "
                );

            } else {

                writer.write(indent + item);
                writer.newLine();
            }
        }
    }

    /**
     * Finds the project root by searching for the .git directory.
     *
     * The search starts from the current working directory
     * and moves upward until the project root is found.
     *
     * Version:
     * --------
     * specification: Esteban Barracho (v.1 01/10/26)
     * implement: Esteban Barracho (v.1 01/10/26)
     *
     * @return the nearest ancestor containing a Git metadata directory
     * @throws IllegalStateException if no ancestor contains that directory
     */
    private static Path findProjectRoot() {

        Path current = Paths.get("")
                .toAbsolutePath()
                .normalize();

        while (current != null) {

            if (Files.isDirectory(current.resolve(".git"))) {
                return current;
            }

            current = current.getParent();
        }

        throw new IllegalStateException(
                "Project root not found: no .git directory found."
        );
    }

    /**
     * Writes a fresh UTF-8 {@code structure.txt} at the Git project root.
     *
     * Version:
     * --------
     * specification: Esteban Barracho (v.3 01/10/26)
     * implement: Esteban Barracho (v.3 01/10/26)
     *
     * @throws IOException if the tree cannot be read or the output cannot be written
     */
    public static void generateStructure() throws IOException {

        Path projectRoot = findProjectRoot();

        Path outputPath = projectRoot.resolve("structure.txt");

        try (BufferedWriter writer = Files.newBufferedWriter(
                outputPath,
                StandardCharsets.UTF_8
        )) {

            writer.write("Structure du projet :");
            writer.newLine();
            writer.newLine();

            String rootName = projectRoot
                    .getFileName()
                    .toString();

            writer.write(rootName + "/");
            writer.newLine();

            writeTree(
                    projectRoot,
                    writer,
                    "    "
            );
        }

        System.out.println(
                "structure.txt generated successfully:"
        );

        System.out.println(
                outputPath.toAbsolutePath()
        );
    }

    /**
     * Runs the structure generator and reports failures to the error stream.
     *
     * @param args command-line arguments unused by the generator
     */
    public static void main(String[] args) {

        try {

            generateStructure();

        } catch (IOException | IllegalStateException e) {

            System.err.println(
                    "Error while generating project structure: "
                            + e.getMessage()
            );
        }
    }
}
